const dotenv = require('dotenv');
const path = require('path');
const Joi = require('@hapi/joi');

dotenv.config({ path: path.join(__dirname, '../../.env') });

const envVarsSchema = Joi.object()
	.keys({
		NODE_ENV: Joi.string()
			.valid('production', 'development', 'test')
			.required(),
		PORT: Joi.number().default(3000),

		JWT_SECRET: Joi.string().required().description('JWT secret key'),
		JWT_ACCESS_EXPIRATION_MINUTES: Joi.number()
			.default(7 * 24 * 60)
			.description('minutes after which access tokens expire (7 days)'),
		JWT_REFRESH_EXPIRATION_DAYS: Joi.number()
			.default(30)
			.description('days after which refresh tokens expire'),

		COOKIE_EXPIRATION_HOURS: Joi.number()
			.default(24)
			.description('hours after which httpOnly cookie expire'),

		MONGODB_URL: Joi.string().required().description('MongoDB connection URL'),

		SMTP_HOST: Joi.string().description('server that will send the emails'),
		SMTP_PORT: Joi.number().description(
			'port to connect to the email server'
		),
		SMTP_USERNAME: Joi.string().description('username for email server'),
		SMTP_PASSWORD: Joi.string().description('password for email server'),
		EMAIL_FROM: Joi.string().description(
			'the from field in the emails sent by the app'
		),
		AWS_REGION: Joi.string().description('AWS region for S3'),
		AWS_ACCESS_KEY_ID: Joi.string().description('AWS access key'),
		AWS_SECRET_ACCESS_KEY: Joi.string().description('AWS secret key'),
		AWS_S3_BUCKET: Joi.string().description('S3 bucket name'),
		R2_ACCOUNT_ID: Joi.string().description('Cloudflare Account ID for R2'),
		R2_ACCESS_KEY_ID: Joi.string().description('Cloudflare R2 Access Key ID'),
		R2_SECRET_ACCESS_KEY: Joi.string().description('Cloudflare R2 Secret Access Key'),
		R2_BUCKET_NAME: Joi.string().description('Cloudflare R2 Bucket Name'),
		R2_PUBLIC_URL: Joi.string().description('Cloudflare R2 Public URL or Custom Domain'),
		APP_DOMAIN: Joi.string().default('erp.eliteedition.in').description('Primary canonical domain'),
		APP_URL: Joi.string().default('https://erp.eliteedition.in').description('Primary public HTTPS origin'),
		ALLOWED_HOSTS: Joi.string().allow('').description('Comma-separated allowed Host header values'),
		CORS_ALLOWED_ORIGINS: Joi.string().allow('').description('Comma-separated allowed CORS origins'),
		LEGACY_SERVER_IPS: Joi.string().default('3.7.174.180').description('Comma-separated legacy server IPs'),
		COOKIE_DOMAIN: Joi.string().allow('').description('Auth cookie domain override'),
	})
	.unknown();

const { value: envVars, error } = envVarsSchema
	.prefs({ errors: { label: 'key' } })
	.validate(process.env);

if (error) {
	throw new Error(`Config validation error: ${error.message}`);
}

const appEnv = require('./appEnv');

module.exports = {
	env: envVars.NODE_ENV,
	port: envVars.PORT,
	app: {
		domain: envVars.APP_DOMAIN || appEnv.appDomain,
		url: (envVars.APP_URL || appEnv.appUrl).replace(/\/+$/, ''),
		allowedHosts: appEnv.allowedHosts,
		corsAllowedOrigins: appEnv.corsAllowedOrigins,
		legacyServerIps: appEnv.legacyServerIps,
		cookieDomain: envVars.COOKIE_DOMAIN || appEnv.cookieDomain,
	},
	pagination: {
		limit: 10,
		page: 1,
	},
	jwt: {
		secret: envVars.JWT_SECRET,
		accessExpirationMinutes: envVars.JWT_ACCESS_EXPIRATION_MINUTES,
		refreshExpirationDays: envVars.JWT_REFRESH_EXPIRATION_DAYS,
		resetPasswordExpirationMinutes: 10,
	},
	cookie: {
		cookieExpirationHours: envVars.COOKIE_EXPIRATION_HOURS,
	},
	mongoose: {
		url: envVars.MONGODB_URL,
		options: {},
	},
	email: {
		smtp: {
			host: envVars.SMTP_HOST,
			port: envVars.SMTP_PORT,
			secure: Number(envVars.SMTP_PORT) === 465,
			auth: {
				user: envVars.SMTP_USERNAME,
				pass: envVars.SMTP_PASSWORD,
			},
		},
		from: envVars.EMAIL_FROM,
	},
	aws: {
		region: envVars.AWS_REGION,
		accessKeyId: envVars.AWS_ACCESS_KEY_ID,
		secretAccessKey: envVars.AWS_SECRET_ACCESS_KEY,
		bucketName: envVars.AWS_S3_BUCKET,
	},
	r2: {
		accountId: envVars.R2_ACCOUNT_ID,
		accessKeyId: envVars.R2_ACCESS_KEY_ID,
		secretAccessKey: envVars.R2_SECRET_ACCESS_KEY,
		bucketName: envVars.R2_BUCKET_NAME,
		publicUrl: envVars.R2_PUBLIC_URL,
	},
};
