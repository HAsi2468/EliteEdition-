const express = require('express');
const fs = require('fs');
require('./polyfills/crypto');
const helmet = require('helmet');
const xss = require('xss-clean');
const compression = require('compression');
const { createCorsMiddleware } = require('./middlewares/cors.middleware');
const cookieParser = require('cookie-parser');
const httpStatus = require('http-status').default;
const config = require('./config/config');
const morgan = require('./config/morgan');
const jwt = require('./config/jwt');
const mongoSanitize = require('express-mongo-sanitize');
const { authLimiter, apiLimiter } = require('./middlewares/rateLimiter');
const { createCspMiddleware } = require('./middlewares/csp');
const routes = require('./routes/v1');
// In PM2 cluster mode, only execute background schedulers on the primary instance (instance 0)
// This prevents multiple cluster workers from racing and saturating CPU/MongoDB with duplicate jobs
const isPrimaryInstance = !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0';
if (isPrimaryInstance) {
  require('./schedule/fetchFromAPISScheduler');
  require('./schedule/myntraScheduler').startMyntraScheduler();
  require('./schedule/eodExecutiveBriefingScheduler').startEodExecutiveBriefingScheduler();
  require('./schedule/infrastructureBillingScheduler').startInfrastructureBillingScheduler();
  require('./schedule/catalogImageSyncScheduler').startCatalogImageSyncScheduler();
  require('./schedule/chatOrphanCleanupScheduler').startChatOrphanCleanupScheduler();
  require('./schedule/signedCopyScheduler').startSignedCopyScheduler();
  require('./schedule/sampleTrackingScheduler').startSampleTrackingScheduler();
}
const { errorConverter, errorHandler } = require('./middlewares/error');
const ApiError = require('./utils/ApiError');
const userModel = require('./db/models/user.model');
const { csrfManager } = require('./utils/csrfManager');
const { verifyCsrfToken } = require('./middlewares/csrf.middleware');
const { safeRestGuard } = require('./middlewares/safeRestGuard');

const app = express();


// Trust reverse proxy (Nginx) so client IP and rate limiting are properly identified
app.set('trust proxy', 1);

// ─── HOST GUARD ──────────────────────────────────────────────────────────────
// Block all requests that do not originate from the official domain.
// This prevents direct access to the Node.js process via raw IP:port.
const ALLOWED_HOSTS = [
  'erp.eliteedition.in',
  'www.erp.eliteedition.in',
  'localhost',
  '127.0.0.1',
];

app.use((req, res, next) => {
  // In test/dev mode skip the guard entirely
  if (config.env !== 'production') return next();

  const host = (req.headers['x-forwarded-host'] || req.headers['host'] || '').toLowerCase().split(':')[0].trim();

  const isAllowed = ALLOWED_HOSTS.some(
    (allowed) => host === allowed || host.endsWith('.' + allowed)
  );

  if (!isAllowed) {
    // Return a plain 403 – no HTML, no redirect that could be followed
    res.status(403).set('Content-Type', 'text/plain').end(
      'Access Denied: Direct IP access is not permitted. Use https://erp.eliteedition.in'
    );
    return;
  }

  next();
});
// Injects correlation ID (req.id / X-Request-ID) and tracks request start time
const requestIdMiddleware = require('./middlewares/requestId.middleware');
app.use(requestIdMiddleware);

if (config.env !== 'test') {
	app.use(morgan.successHandler);
	app.use(morgan.errorHandler);
}

// Comprehensive Helmet Security Headers Suite with Hardened CSP (SEC-005)
app.use(
	helmet({
		contentSecurityPolicy: {
			directives: {
				defaultSrc: ["'self'"],
				scriptSrc: ["'self'"],
				styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
				fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
				imgSrc: [
					"'self'",
					'data:',
					'blob:',
					'https://*.r2.dev',
					'https://*.cloudflarestorage.com',
					'https://*.s3.amazonaws.com',
					'https://*.amazonaws.com',
					'https://lh3.googleusercontent.com',
					'https://*.googleusercontent.com',
					'https://drive.google.com',
					'https://*.giphy.com',
					'https://media*.giphy.com',
					'https://i.giphy.com',
					'https://*.gph.is',
					'https://*.tenor.com',
					'https://media.tenor.com',
					'https://tenor.com',
					'https://*.myntassets.com',
					'https://*.flixcart.com',
					'https://*.media-amazon.com',
					'https://*.unicommerce.com',
					'https://*.cloudfront.net',
				],
				connectSrc: [
					"'self'",
					'https://erp.eliteedition.in',
					'wss://erp.eliteedition.in',
					'ws://localhost:3001',
					'http://localhost:3001',
					'https://*.r2.dev',
					'https://*.cloudflarestorage.com',
					'https://*.s3.amazonaws.com',
					'https://api.giphy.com',
					'https://*.giphy.com',
					'https://tenor.googleapis.com',
					'https://api.postalpincode.in',
					'https://ifsc.razorpay.com',
				],
				mediaSrc: ["'self'", 'blob:', 'data:', 'https://*.r2.dev'],
				objectSrc: ["'self'", 'blob:', 'data:', 'https://*.r2.dev'],
				frameSrc: ["'self'", 'blob:', 'data:', 'chrome-extension:', 'https://docs.google.com', 'https://*.r2.dev'],
				childSrc: ["'self'", 'blob:', 'data:', 'chrome-extension:', 'https://docs.google.com', 'https://*.r2.dev'],
				upgradeInsecureRequests: [],
			},
		},
		crossOriginResourcePolicy: { policy: 'cross-origin' },
		crossOriginEmbedderPolicy: false,
		crossOriginOpenerPolicy: { policy: 'same-origin' },
		hsts: {
			maxAge: 31536000,
			includeSubDomains: true,
			preload: true,
		},
		frameguard: { action: 'sameorigin' },
		noSniff: true,
		xssFilter: true,
		referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
		dnsPrefetchControl: { allow: false },
		permittedCrossDomainPolicies: { permittedPolicies: 'none' },
	})
);

// Header Deduplication: Ensure HSTS and X-Frame-Options are sent only once across proxy hops (SEC-005)
app.use((req, res, next) => {
  const origSetHeader = res.setHeader;
  const seenHeaders = new Set();
  res.setHeader = function(name, value) {
    const lower = String(name).toLowerCase();
    if (lower === 'x-frame-options' || lower === 'strict-transport-security') {
      if (seenHeaders.has(lower)) {
        return this;
      }
      seenHeaders.add(lower);
    }
    return origSetHeader.call(this, name, value);
  };
  next();
});

// Strict Privilege Spoofing Gate (SEC-006): Reject requests attempting client-sent role spoofing with 403
app.use((req, res, next) => {
  const isLoopback = req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1' || req.connection?.remoteAddress === '127.0.0.1';
  const isInternalApproval = isLoopback && req.headers['x-internal-service'] === 'approval-executor' && req.headers['x-approval-execution'] === 'true';
  if (isInternalApproval) {
    return next();
  }

  const SPOOFABLE_PRIVILEGE_HEADERS = ['x-user-role', 'x-is-admin', 'x-operator-override'];
  const detected = SPOOFABLE_PRIVILEGE_HEADERS.find(h => req.headers[h] !== undefined);
  if (detected) {
    return res.status(403).json({
      success: false,
      code: 'PRIVILEGE_SPOOFING_DETECTED',
      error: `Forbidden: Client-supplied privilege header '${detected}' is strictly prohibited.`
    });
  }
  delete req.headers['x-user-id'];
  delete req.headers['x-user-name'];
  next();
});

// Query & Parameter Operator Injection Guard (SEC-003): Reject query parameters with NoSQL operators
app.use((req, res, next) => {
  const hasOperator = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    for (const key of Object.keys(obj)) {
      if (key.startsWith('$') || (typeof obj[key] === 'object' && hasOperator(obj[key]))) {
        return true;
      }
    }
    return false;
  };

  if (hasOperator(req.query) || hasOperator(req.params)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_QUERY_PARAMETER',
      error: 'Query parameter contains prohibited operators or malformed structure.'
    });
  }
  next();
});

// Production-grade hardened CORS middleware engine
app.use(createCorsMiddleware());

// parse cookies for session authentication and CSRF Double-Submit token extraction
app.use(cookieParser());

const { requireAuth } = require('./middlewares/auth.middleware');

const isPublicRoute = (path) => {
  const p = (path || '').toLowerCase();
  return (
    p === '/api/health' ||
    p === '/health' ||
    p === '/v1/health' ||
    p === '/v1/auth/ping' ||
    p === '/api/v1/auth/ping' ||
    p === '/api/v1/ping' ||
    p === '/v1/ping' ||
    p === '/ping' ||
    p.startsWith('/v1/auth') ||
    p.startsWith('/api/v1/auth') ||
    p === '/v1/notifications/vapid-key' ||
    p === '/api/v1/notifications/vapid-key' ||
    p === '/v1/notifications/focus' ||
    p === '/api/v1/notifications/focus' ||
    p === '/v1/clients/login' ||
    p === '/api/v1/clients/login' ||
    p.startsWith('/v1/verify') ||
    p.startsWith('/api/v1/verify') ||
    p.startsWith('/verify') ||
    p.startsWith('/v1/telemetry') ||
    p.startsWith('/api/v1/telemetry') ||
    p === '/v1/designs/download-zip' ||
    p === '/api/v1/designs/download-zip' ||
    p.startsWith('/v1/upload/download') ||
    p.startsWith('/api/v1/upload/download') ||
    p.startsWith('/v1/upload/preview') ||
    p.startsWith('/api/v1/upload/preview') ||
    p.startsWith('/v1/storefront') ||
    p.startsWith('/api/v1/storefront') ||
    p.startsWith('/storefront') ||
    p.startsWith('/v1/failureinventory') ||
    p.startsWith('/api/v1/failureinventory') ||
    p.startsWith('/failureinventory') ||
    p.startsWith('/v1/myntra/webhook') ||
    p.startsWith('/api/v1/myntra/webhook')
  );
};

// Early Auth Guard: Enforce valid Bearer token verification BEFORE body-parsing on all protected /v1 endpoints
// Prevents unauthenticated malformed JSON probes (e.g. POST '{') from throwing 400 before authentication
const earlyAuthGuard = (req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  const targetPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  if (isPublicRoute(targetPath)) {
    return next();
  }
  return requireAuth(req, res, next);
};

app.use(['/v1', '/api/v1'], earlyAuthGuard);

// parse json request body (runs only after early auth guard for protected endpoints)
app.use(express.json({ limit: '50mb' }));

// parse urlencoded request body
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// sanitize request data against MongoDB Operator Injection
app.use(mongoSanitize());

// gzip compression
app.use(compression());

const jwtUtils = require('./utils/auth');

const clientModel = require('./db/models/client.model');
const { fieldLevelSanitizer } = require('./middlewares/fieldLevelSanitizer');

// Note: Strict JWT Bearer authentication is enforced globally on /v1 and /api/v1 via restAuthGate below.


// Apply Field-Level Access Control (FLAC) Projection Sanitizer across all API responses
app.use(fieldLevelSanitizer);




// Strict Brute-Force Rate Limiting for authentication & global API protection
app.use(['/v1/auth', '/api/v1/auth', '/v1/clients/login', '/api/v1/clients/login'], authLimiter);
if (config.env === 'production') {
	app.use(['/v1', '/api/v1'], apiLimiter);
}
// Serve static uploads for Chat Image Mocks
const path = require('path');
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), { maxAge: '7d' }));

const _designDirListCache = new Map();
function getCachedDirFiles(dirPath) {
  const now = Date.now();
  const cached = _designDirListCache.get(dirPath);
  if (cached && now - cached.ts < 60000) return cached.files;
  try {
    if (!fs.existsSync(dirPath)) return [];
    const files = fs.readdirSync(dirPath);
    _designDirListCache.set(dirPath, { files, ts: now });
    return files;
  } catch {
    return [];
  }
}

// Serve design images under both /v1/designs and /designs with automatic fallback generator
const imagesDir = path.join(__dirname, '../../elite_edition_images');
app.get('/v1/designs/download-zip', (req, res) => {
  const zipFile = path.join(__dirname, '../uploads/elite_edition_images.zip');
  if (fs.existsSync(zipFile)) {
    return res.download(zipFile, 'elite_edition_images.zip');
  }
  res.status(404).json({ error: 'Zip file not found' });
});

app.get(['/v1/designs/:filename', '/designs/:filename'], async (req, res, next) => {
  // Only handle GET and HEAD requests for image serving
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const rawFilename = req.params.filename || '';
  let filename = rawFilename;
  try { filename = decodeURIComponent(rawFilename); } catch (e) {}
  
  // Bypass image serving middleware for MongoDB ObjectId (API endpoints: /v1/designs/:id)
  if (/^[0-9a-fA-F]{24}$/.test(rawFilename) || /^[0-9a-fA-F]{24}$/.test(filename)) {
    return next();
  }

  const cleanName = filename.replace(/\.(jpg|jpeg|png|webp|gif|svg)$/i, '').trim();
  if (!cleanName) return next();

  // Bypass image serving middleware for reserved API subpaths
  const reservedApiSubpaths = ['next-number', 'categories', 'import-pkd-orders', 'download-zip'];
  if (reservedApiSubpaths.includes(cleanName.toLowerCase())) {
    return next();
  }

  const isThumb = req.query.thumb === '1' || req.query.thumbnail === '1' || Boolean(req.query.w);
  const targetWidth = Math.min(1000, Math.max(100, parseInt(req.query.w, 10) || 360));
  const thumbsDir = path.join(process.cwd(), 'uploads/thumbs');
  const cacheDir = path.join(process.cwd(), 'uploads/cache');
  try {
    if (!fs.existsSync(thumbsDir)) fs.mkdirSync(thumbsDir, { recursive: true });
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
  } catch (e) {}

  let sharp;
  try { sharp = require('sharp'); } catch (e) {}

  const thumbCacheKey = `${cleanName.toUpperCase().replace(/[^A-Z0-9_-]/g, '_')}_w${targetWidth}.jpg`;
  const thumbPath = path.join(thumbsDir, thumbCacheKey);

  // 1. If thumbnail was requested and is already cached on disk, send it immediately in < 5ms
  if (isThumb && fs.existsSync(thumbPath)) {
    try {
      if (fs.statSync(thumbPath).size > 50) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
        return res.sendFile(thumbPath);
      }
    } catch (e) {}
  }

  // 2. Check if any matching photo file exists locally in imagesDir, uploads, or cache
  try {
    const searchDirs = [imagesDir, path.join(__dirname, '../uploads'), path.join(process.cwd(), 'uploads'), cacheDir];
    for (const sDir of searchDirs) {
      const files = getCachedDirFiles(sDir);
      if (files.length === 0) continue;
      const targetUpper = cleanName.toUpperCase();

      // Pass 1: EXACT match MUST always take precedence (prevents ED-487(1).jpg from overriding ED-487.jpg)
      let matchedFile = files.find(f => {
        if (f.startsWith('.')) return false;
        const fBase = f.replace(/\.(jpg|jpeg|png|webp|gif|svg)$/i, '').trim().toUpperCase();
        return fBase === targetUpper || f.toUpperCase() === filename.toUpperCase();
      });

      // Pass 2: Variation / prefix match ONLY if exact match was not found
      if (!matchedFile) {
        matchedFile = files.find(f => {
          if (f.startsWith('.')) return false;
          const fBase = f.replace(/\.(jpg|jpeg|png|webp|gif|svg)$/i, '').trim().toUpperCase();
          return fBase.startsWith(targetUpper + ' ') ||
                 fBase.startsWith(targetUpper + '(') ||
                 fBase.startsWith(targetUpper + '-');
        });
      }

      if (matchedFile) {
        const fullPath = path.join(sDir, matchedFile);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 100) {
          // If thumbnail requested and sharp is available, generate & cache thumbnail
          if (isThumb && sharp) {
            try {
              await sharp(fullPath)
                .resize({ width: targetWidth, withoutEnlargement: true })
                .jpeg({ quality: 80, progressive: true })
                .toFile(thumbPath);
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Content-Type', 'image/jpeg');
              res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
              return res.sendFile(thumbPath);
            } catch (sharpErr) {
              console.warn('Sharp thumbnail resize error on local file:', sharpErr.message);
            }
          }

          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Cache-Control', 'public, max-age=2592000');
          return res.sendFile(fullPath);
        }
      }
    }
  } catch (e) {
    console.warn('Smart local image lookup error:', e.message);
  }

  // 3. If not found locally and not an explicit fallback request, fetch from Cloudflare R2
  const isExplicitFallback = req.query.fallback === '1' || req.query.svg === '1';
  if (!isExplicitFallback && config.r2 && config.r2.publicUrl) {
    const r2Base = config.r2.publicUrl.replace(/\/+$/, '');
    const axios = require('axios');
    const r2Candidates = [];

    // If filename is already a multer upload key (image-178...) or blob-
    if (cleanName.startsWith('image-') || cleanName.startsWith('blob-')) {
      r2Candidates.push(`sample_reference/${encodeURIComponent(cleanName)}`);
      r2Candidates.push(`sample_reference/${encodeURIComponent(cleanName)}.jpg`);
      r2Candidates.push(`sample_reference/${encodeURIComponent(cleanName)}.webp`);
      r2Candidates.push(`sample_reference/${encodeURIComponent(cleanName)}.png`);
      r2Candidates.push(`design_samples/${encodeURIComponent(cleanName)}`);
      r2Candidates.push(`design_samples/${encodeURIComponent(cleanName)}.webp`);
      r2Candidates.push(`design_samples/${encodeURIComponent(cleanName)}.jpg`);
      r2Candidates.push(`designs/drow_design/${encodeURIComponent(cleanName)}`);
      r2Candidates.push(`designs/drow_design/${encodeURIComponent(cleanName)}.webp`);
      r2Candidates.push(`designs/${encodeURIComponent(cleanName)}`);
      r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.jpg`);
      r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.webp`);
    } else if (/\.(jpg|jpeg|png|webp|gif|svg)$/i.test(filename)) {
      r2Candidates.push(`sample_reference/${encodeURIComponent(filename)}`);
      r2Candidates.push(`design_samples/${encodeURIComponent(filename)}`);
      r2Candidates.push(`designs/drow_design/${encodeURIComponent(filename)}`);
      r2Candidates.push(`designs/colour_matching/${encodeURIComponent(filename)}`);
      r2Candidates.push(`designs/stage_3/${encodeURIComponent(filename)}`);
      r2Candidates.push(`designs/final_design/${encodeURIComponent(filename)}`);
      r2Candidates.push(`designs/${encodeURIComponent(filename)}`);
      r2Candidates.push(`uploads/${encodeURIComponent(filename)}`);
      r2Candidates.push(encodeURIComponent(filename));
    }

    // Check MongoDB design, jobcard, or designer task record if cleanName looks like a design identifier
    try {
      const db = require('./db/models');
      const dDoc = await db.Design.findOne({
        $or: [{ designName: cleanName }, { designNo: cleanName }]
      }).lean();
      let matchedImgUrl = dDoc?.imageUrl || dDoc?.imageUrl1 || dDoc?.imageUrl2 || '';

      if (!matchedImgUrl) {
        const jDoc = await db.JobCard.findOne({
          $or: [{ designName: cleanName }, { designNo: cleanName }, { jobNo: cleanName }]
        }).lean();
        matchedImgUrl = jDoc?.imageUrl1 || jDoc?.imageUrl || jDoc?.imageUrl2 || '';
      }

      if (!matchedImgUrl) {
        const tDoc = await db.DesignerTask.findOne({
          $or: [{ designName: cleanName }, { taskNo: cleanName }]
        }).lean();
        matchedImgUrl = tDoc?.sampleImage || tDoc?.outputImage || (tDoc?.finalDesignImages && tDoc.finalDesignImages[0]) || (tDoc?.drowDesignImages && tDoc.drowDesignImages[0]) || '';
      }

      if (matchedImgUrl) {
        const strippedKey = matchedImgUrl.replace(/^https?:\/\/[^\/]+\//, '').replace(/^\/+/, '').split('?')[0];
        if (strippedKey) {
          r2Candidates.unshift(strippedKey);
        }
      }
    } catch (e) {}

    // Add standard extension variations on R2
    r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.jpg`);
    r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.jpeg`);
    r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.png`);
    r2Candidates.push(`designs/${encodeURIComponent(cleanName)}.webp`);
    r2Candidates.push(`designs/${encodeURIComponent(cleanName)}`);

    // De-duplicate candidate list
    const uniqueKeys = Array.from(new Set(r2Candidates));

    for (const key of uniqueKeys) {
      try {
        const r2Res = await axios.get(`${r2Base}/${key}`, {
          responseType: 'arraybuffer',
          timeout: 4500,
          headers: { 'User-Agent': 'Mozilla/5.0 EliteEdition-Proxy' }
        });
        if (r2Res.status === 200 && r2Res.data && r2Res.data.length > 50) {
          const buffer = Buffer.from(r2Res.data);
          
          // Save master copy to local cache so R2 is never hit twice
          const localMasterCachePath = path.join(cacheDir, `${cleanName.toUpperCase().replace(/[^A-Z0-9_-]/g, '_')}.jpg`);
          try {
            fs.writeFileSync(localMasterCachePath, buffer);
          } catch (writeErr) {}

          // If thumbnail requested and sharp is available, generate & cache thumbnail
          if (isThumb && sharp) {
            try {
              await sharp(buffer)
                .resize({ width: targetWidth, withoutEnlargement: true })
                .jpeg({ quality: 80, progressive: true })
                .toFile(thumbPath);
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Content-Type', 'image/jpeg');
              res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
              return res.sendFile(thumbPath);
            } catch (sharpErr) {
              console.warn('Sharp thumbnail resize error on R2 buffer:', sharpErr.message);
            }
          }

          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
          res.setHeader('Content-Type', r2Res.headers['content-type'] || 'image/jpeg');
          res.setHeader('Cache-Control', 'public, max-age=2592000');
          return res.send(buffer);
        }
      } catch (err) {
        // Continue to next candidate
      }
    }
  }

  // If a blob or raw upload image was not found, return 404 rather than displaying a misleading placeholder badge
  if (cleanName.toLowerCase().startsWith('blob-') || cleanName.toLowerCase().startsWith('image-')) {
    return res.status(404).send('Image not found');
  }

  const displayName = cleanName ? cleanName.toUpperCase() : 'DESIGN';

  let hash = 0;
  for (let i = 0; i < displayName.length; i++) {
    hash = displayName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const absHash = Math.abs(hash);

  const palettes = [
    { bg1: '#1e1b4b', bg2: '#312e81', bg3: '#4338ca', accent: '#fbbf24', secondary: '#818cf8' },
    { bg1: '#064e3b', bg2: '#047857', bg3: '#059669', accent: '#f59e0b', secondary: '#34d399' },
    { bg1: '#831843', bg2: '#be123c', bg3: '#e11d48', accent: '#fef08a', secondary: '#fb7185' },
    { bg1: '#0f172a', bg2: '#1e293b', bg3: '#334155', accent: '#38bdf8', secondary: '#94a3b8' },
    { bg1: '#4c1d95', bg2: '#6d28d9', bg3: '#7c3aed', accent: '#fde047', secondary: '#c084fc' },
    { bg1: '#701a75', bg2: '#a21caf', bg3: '#c026d3', accent: '#fb7185', secondary: '#e879f9' },
    { bg1: '#78350f', bg2: '#b45309', bg3: '#d97706', accent: '#fef08a', secondary: '#fbbf24' }
  ];

  const p = palettes[absHash % palettes.length];
  const patternType = absHash % 4;

  let patternElements = '';
  if (patternType === 0) {
    patternElements = `
      <g opacity="0.2" stroke="${p.accent}" stroke-width="1.5" fill="none">
        <circle cx="150" cy="100" r="80" />
        <circle cx="150" cy="100" r="60" stroke-dasharray="6,6" />
        <circle cx="150" cy="100" r="40" />
        <path d="M 150 20 L 150 180 M 70 100 L 230 100 M 93 43 L 207 157 M 93 157 L 207 43" />
        <circle cx="450" cy="300" r="90" />
        <circle cx="450" cy="300" r="70" stroke-dasharray="8,8" />
        <circle cx="450" cy="300" r="45" />
        <path d="M 450 210 L 450 390 M 360 300 L 540 300 M 386 236 L 514 364 M 386 364 L 514 236" />
      </g>`;
  } else if (patternType === 1) {
    patternElements = `
      <g opacity="0.22" stroke="${p.accent}" stroke-width="1.2" fill="none">
        <pattern id="grid_${absHash}" width="60" height="60" patternUnits="userSpaceOnUse">
          <path d="M 30 0 L 60 30 L 30 60 L 0 30 Z" />
          <circle cx="30" cy="30" r="8" fill="${p.secondary}" opacity="0.3" />
        </pattern>
        <rect width="600" height="400" fill="url(#grid_${absHash})" />
      </g>`;
  } else if (patternType === 2) {
    patternElements = `
      <g opacity="0.25" fill="none" stroke-width="2">
        <path d="M -50 100 Q 150 300 350 100 T 750 300" stroke="${p.accent}" opacity="0.6" />
        <path d="M -50 140 Q 150 340 350 140 T 750 340" stroke="${p.secondary}" opacity="0.5" />
        <path d="M -50 180 Q 150 380 350 180 T 750 380" stroke="${p.accent}" opacity="0.4" />
        <path d="M -50 220 Q 150 420 350 220 T 750 420" stroke="${p.secondary}" opacity="0.3" />
      </g>`;
  } else {
    patternElements = `
      <g opacity="0.2" fill="${p.accent}">
        <circle cx="100" cy="80" r="35" />
        <circle cx="300" cy="80" r="35" />
        <circle cx="500" cy="80" r="35" />
        <circle cx="200" cy="240" r="45" />
        <circle cx="400" cy="240" r="45" />
        <circle cx="100" cy="360" r="35" />
        <circle cx="300" cy="360" r="35" />
        <circle cx="500" cy="360" r="35" />
      </g>`;
  }

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
  <defs>
    <linearGradient id="bgGrad_${absHash}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bg1}" />
      <stop offset="50%" stop-color="${p.bg2}" />
      <stop offset="100%" stop-color="${p.bg3}" />
    </linearGradient>
    <linearGradient id="goldGrad_${absHash}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${p.accent}" />
      <stop offset="50%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="${p.accent}" />
    </linearGradient>
  </defs>

  <!-- Base Fabric Background -->
  <rect width="600" height="400" fill="url(#bgGrad_${absHash})" />
  
  <!-- Textile Pattern Overlay -->
  ${patternElements}

  <!-- Center Decorative Frame -->
  <rect x="90" y="105" width="420" height="190" rx="16" fill="rgba(15, 23, 42, 0.8)" stroke="url(#goldGrad_${absHash})" stroke-width="2.5" />
  <rect x="98" y="113" width="404" height="174" rx="12" fill="none" stroke="${p.secondary}" stroke-width="1" opacity="0.4" />

  <!-- Header Icon & Category Badge -->
  <circle cx="300" cy="150" r="20" fill="rgba(255,255,255,0.1)" stroke="${p.accent}" stroke-width="1.5" />
  <path d="M 292 156 L 300 141 L 308 156 Z" fill="${p.accent}" />

  <!-- Design Title -->
  <text x="300" y="210" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="2">${displayName}</text>
  
  <!-- Subtitle -->
  <text x="300" y="248" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600" fill="${p.accent}" text-anchor="middle" letter-spacing="1">ELITE DIGITAL PRINTS • MASTER CATALOGUE</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(svg);
});

// Serve frontend static build assets
const distCandidates = [
	path.join(__dirname, '../elite_edition_website_dist'),
	path.join(__dirname, '../elite_edition_website/dist'),
	path.join(process.cwd(), 'elite_edition_website_dist'),
	path.join(process.cwd(), 'elite_edition_website/dist'),
];
const websiteDistPath = distCandidates.find(p => fs.existsSync(p)) || distCandidates[0];
app.use(express.static(websiteDistPath, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.json') || filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (filePath.includes('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Safe REST Semantics Guard: architectural protection against mutations on GET/HEAD
app.use(safeRestGuard);

// Dedicated Anti-CSRF Handshake Handlers (Phase 3 - GET/POST /api/v1/auth/csrf-token)
app.get(
  ['/api/v1/auth/csrf-token', '/v1/auth/csrf-token', '/api/v1/csrf-token', '/v1/csrf-token'],
  csrfManager.handshakeHandler
);
app.post(
  ['/api/v1/auth/csrf-token', '/v1/auth/csrf-token', '/api/v1/csrf-token', '/v1/csrf-token'],
  csrfManager.handshakeHandler
);

// Centralized REST Authentication Gate: ensures req.user is verified (already enforced early before body-parser)
const restAuthGate = (req, res, next) => {
  const targetPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  if (isPublicRoute(targetPath) || req.user) {
    return next();
  }
  return requireAuth(req, res, next);
};

app.use(['/v1', '/api/v1'], restAuthGate);

// 2. Anti-CSRF Verification Middleware: protects all state-changing endpoints (POST/PUT/PATCH/DELETE)
app.use(['/v1', '/api/v1'], verifyCsrfToken);

// 3. Distributed Redis Idempotency Engine: prevents duplicate submission & network replay races
const redisIdempotencyMiddleware = require('./middlewares/redisIdempotency.middleware');
app.use(['/v1', '/api/v1'], redisIdempotencyMiddleware({ required: false }));

// 4. Universal Admin Change Review & Approval Interceptor
const { approvalInterceptor } = require('./middlewares/approvalInterceptor.middleware');
app.use(['/v1', '/api/v1'], approvalInterceptor);

app.use('/v1', routes);
app.use('/api/v1', routes);
app.use('/api/chat', require('./routes/v1/chat.route'));
app.use('/api/infrastructure', require('./routes/infrastructureRoutes'));

// Public verification route for physical challan, job card, and tax invoice QR scanning (without /v1 prefix)
app.use('/verify/challan', require('./routes/v1/challanVerification.route'));
app.use('/verify/jobcard', require('./routes/v1/jobCardVerification.route'));
app.use('/verify/invoice', require('./routes/v1/invoiceVerification.route'));

// Myntra Partner Outbound & Mockify Simulator routes (without /v1 and with /v1 prefix)
const myntraStorefrontRoutes = require('./routes/v1/myntraStorefront.route');
const myntraStorefrontController = require('./controllers/myntraStorefront.controller');
app.use('/storefront/v4', myntraStorefrontRoutes);
app.use('/api/v1/storefront/v4', myntraStorefrontRoutes);
app.use('/v1/storefront/v4', myntraStorefrontRoutes);

app.post('/failureinventory/update', myntraStorefrontController.failureInventoryUpdate);
app.post('/api/v1/failureinventory/update', myntraStorefrontController.failureInventoryUpdate);
app.post('/v1/failureinventory/update', myntraStorefrontController.failureInventoryUpdate);

// Lightweight universal health ping handler for load balancers, CI/CD smoke tests & monitoring
app.get(['/api/health', '/health', '/v1/health', '/api/v1/ping', '/v1/ping', '/ping'], (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    timestamp: Date.now(),
    service: 'elite-edition-backend'
  });
});

// send back a 404 error for any unknown api request
app.use(['/v1', '/api/v1'], (req, res, next) => {
	next(new ApiError(httpStatus.NOT_FOUND, 'Not found'));
});

// Serve frontend website with no-cache headers to ensure users always receive the latest version
app.get('*', (req, res, next) => {
	if (
    req.path.startsWith('/v1') ||
    req.path.startsWith('/api/v1') ||
    req.path.startsWith('/uploads') ||
    req.path.startsWith('/designs') ||
    req.path.startsWith('/verify/challan') ||
    req.path.startsWith('/verify/jobcard') ||
    req.path.startsWith('/verify/invoice')
  ) {
		return next();
	}

	res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
	res.setHeader('Pragma', 'no-cache');
	res.setHeader('Expires', '0');
	res.sendFile(path.join(websiteDistPath, 'index.html'));
});

// convert error to ApiError, if needed
app.use(errorConverter);

// handle error
app.use(errorHandler);

module.exports = app;
