import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Edit2, Trash2, Search, Plus, SlidersHorizontal, RefreshCw, Eye, Tag, Printer, Building2 } from 'lucide-react';
import BrandManagerModal from './BrandManagerModal';
import { matchSearchQuery } from '../utils/searchUtils';
import { SmartThumbnail } from './common/SmartThumbnail';
import { ErpTh, MasterCheckboxTh, RowCheckboxTd, getRowHighlightStyle } from './common/ErpTableParts';
import { generateCode128Svg, resolveItemSize, resolveBarcodeTitle, resolveBarcodeSkuAndSize } from '../utils/barcodeHelper';
import { extractApiProductImage } from '../utils/imageUrlHelper';
import { extractBaseSku } from '../utils/skuHelper';

export default function ProductCatalogGrid({ items, onEdit, onDelete, onAdd, onSync, onOpenManager }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sizeFilter, setSizeFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState('All');
  const [sortField, setSortField] = useState('description');
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' or 'desc'
  const [catalogPage, setCatalogPage] = useState(1);
  const [selectedItemMap, setSelectedItemMap] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [showBrandManager, setShowBrandManager] = useState(false);
  const savedBrandManagerScrollRef = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      if (!showBrandManager) {
        const y = window.scrollY || document.documentElement.scrollTop || 0;
        if (y > 0) {
          savedBrandManagerScrollRef.current = y;
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [showBrandManager]);

  const handleOpenBrandManager = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    savedBrandManagerScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setShowBrandManager(true);
  };

  const handleCloseBrandManager = () => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    const targetY = savedBrandManagerScrollRef.current || 0;
    setShowBrandManager(false);
    
    const doScroll = () => {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: targetY, behavior: 'instant' });
      }
    };

    doScroll();
    requestAnimationFrame(doScroll);
    setTimeout(doScroll, 30);
    setTimeout(doScroll, 100);
    setTimeout(doScroll, 300);
  };

  // Managed custom brands in localStorage + Event Listener for real-time updates from Manage Brands
  const [customBrands, setCustomBrands] = useState(() => {
    try {
      const saved = localStorage.getItem('elite_managed_brands');
      return saved ? JSON.parse(saved) : ['ANOUK', 'ELITE EDITION', 'HERA', 'MYNTRA'];
    } catch (err) {
      return ['ANOUK', 'ELITE EDITION', 'HERA', 'MYNTRA'];
    }
  });

  useEffect(() => {
    const handleBrandsUpdated = () => {
      try {
        const saved = localStorage.getItem('elite_managed_brands');
        if (saved) setCustomBrands(JSON.parse(saved));
      } catch (e) {}
    };

    window.addEventListener('storage', handleBrandsUpdated);
    window.addEventListener('elite_brands_updated', handleBrandsUpdated);
    return () => {
      window.removeEventListener('storage', handleBrandsUpdated);
      window.removeEventListener('elite_brands_updated', handleBrandsUpdated);
    };
  }, []);

  const handleAddBrand = (brandName) => {
    const updated = [...customBrands, brandName];
    setCustomBrands(updated);
    try {
      localStorage.setItem('elite_managed_brands', JSON.stringify(updated));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('elite_brands_updated', { detail: updated }));
    } catch (e) {}
  };

  const handleDeleteBrand = (brandName) => {
    const updated = customBrands.filter(b => b.toLowerCase() !== brandName.toLowerCase());
    setCustomBrands(updated);
    try {
      localStorage.setItem('elite_managed_brands', JSON.stringify(updated));
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('elite_brands_updated', { detail: updated }));
    } catch (e) {}
  };

  // Extract unique brands case-insensitively, ignoring 'ALL' / 'All'
  const brandMap = new Map();
  const addBrandCandidate = (val) => {
    if (!val || typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed || trimmed.toUpperCase() === 'ALL') return;
    const key = trimmed.toUpperCase();
    if (!brandMap.has(key)) {
      brandMap.set(key, key);
    }
  };

  (items || []).forEach(item => {
    if (item.brand) addBrandCandidate(item.brand);
    if (Array.isArray(item.brandCodes)) {
      item.brandCodes.forEach(bc => {
        const b = typeof bc === 'object' ? bc.brand : bc;
        addBrandCandidate(b);
      });
    }
  });
  (customBrands || []).forEach(b => addBrandCandidate(b));

  const sortedCatalogBrands = Array.from(brandMap.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  const allBrands = ['All', ...sortedCatalogBrands];

  // Cross-index API product images & descriptions by exact SKU, base SKU, and brandCodes
  const enrichedItems = useMemo(() => {
    const imgMap = new Map();
    const descMap = new Map();
    const isPlaceholderName = (d, s) => {
      if (!d || typeof d !== 'string') return true;
      const t = d.trim();
      if (!t || /^(unnamed product|uniware sku|product|sku|n\/a|-)$/i.test(t)) return true;
      if (s && t.toUpperCase() === String(s).trim().toUpperCase()) return true;
      return false;
    };

    (items || []).forEach((it) => {
      const sku = (it.skuCode || '').trim();
      const base = extractBaseSku(sku).trim().toUpperCase();
      const full = sku.toUpperCase();
      const apiImg = extractApiProductImage(it);
      if (apiImg) {
        if (full && !imgMap.has(full)) imgMap.set(full, apiImg);
        if (base && !imgMap.has(base)) imgMap.set(base, apiImg);
      }
      if (!isPlaceholderName(it.description, sku)) {
        const d = it.description.trim();
        if (full && !descMap.has(full)) descMap.set(full, d);
        if (base && !descMap.has(base)) descMap.set(base, d);
      }
    });

    return (items || []).map((it) => {
      const sku = (it.skuCode || '').trim();
      const base = extractBaseSku(sku).trim().toUpperCase();
      const full = sku.toUpperCase();
      const resolvedImg = extractApiProductImage(it) || imgMap.get(full) || imgMap.get(base) || '';
      let resolvedDesc = !isPlaceholderName(it.description, sku)
        ? it.description.trim()
        : (descMap.get(full) || descMap.get(base) || '');
      if (!resolvedDesc) {
        const brandPrefix = it.brand && !/^(uniware|n\/a|-)$/i.test(it.brand) ? `${it.brand} ` : '';
        const catLabel = it.categoryName && !/^(general|n\/a|-)$/i.test(it.categoryName) ? it.categoryName : 'Kurta Set';
        resolvedDesc = `${brandPrefix}${catLabel} (${extractBaseSku(sku) || sku || 'Item'})`;
      }
      return {
        ...it,
        imageUrl: resolvedImg,
        description: resolvedDesc,
      };
    });
  }, [items]);

  // Get unique sizes for the filter dropdown (exclude stock-status tokens like STOCK_OUT — C-044)
  const sizes = ['All', ...new Set(
    enrichedItems
      .flatMap(item => item.size || [])
      .map(s => String(s || '').trim())
      .filter(s => s && !/stock[_\s-]?out|out[_\s-]?of[_\s-]?stock/i.test(s))
  )];

  // Handle Sort
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Filter & Search Logic (includes description, brand, skuCode, categoryName, color, designName, hsnCode, brandCodes — C-043)
  const filteredItems = enrichedItems
    .filter(item => {
      const matchSearch = matchSearchQuery(item, searchTerm, ['description', 'brand', 'skuCode', 'categoryName', 'color', 'designName', 'hsnCode', 'size']);
      
      const matchSize = sizeFilter === 'All' || (item.size && item.size.includes(sizeFilter));
      
      const matchBrand = brandFilter === 'All' || 
        (item.brand && item.brand.trim().toLowerCase() === brandFilter.trim().toLowerCase()) ||
        (Array.isArray(item.brandCodes) && item.brandCodes.some(bc => {
          const bName = typeof bc === 'object' ? bc.brand : bc;
          return bName && bName.trim().toLowerCase() === brandFilter.trim().toLowerCase();
        }));

      return matchSearch && matchSize && matchBrand;
    })
    .sort((a, b) => {
      let aVal = a[sortField];
      let bVal = b[sortField];
      
      if (aVal === undefined || aVal === null) aVal = '';
      if (bVal === undefined || bVal === null) bVal = '';

      if (typeof aVal === 'string') {
        aVal = aVal.toLowerCase();
        bVal = bVal.toLowerCase();
      }

      if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

  const handleSyncTrigger = async () => {
    setSyncing(true);
    try {
      await onSync();
    } catch (err) {
      console.error(err);
    } finally {
      setSyncing(false);
    }
  };

  // Stock Overview Style Thermal Barcode Sticker Printing (50mm x 25mm 2-up format)
  const printStockBarcode = (item) => {
    const rawSku = item.skuCode || item.sku || 'NO-SKU';
    const availableSizes = Array.isArray(item.size) 
      ? item.size.filter(Boolean).map(s => String(s).trim())
      : (typeof item.size === 'string' && item.size.includes('/') 
          ? item.size.split('/').map(s => s.trim()).filter(Boolean)
          : (typeof item.size === 'string' && item.size.includes(',')
              ? item.size.split(',').map(s => s.trim()).filter(Boolean)
              : []));

    let chosenSize = null;
    if (availableSizes.length > 1) {
      const sizePrompt = window.prompt(
        `Select size to print for SKU "${rawSku}"\nAvailable: [ ${availableSizes.join(', ')} ]\nEnter size:`,
        availableSizes[0]
      );
      if (sizePrompt === null) return;
      if (sizePrompt.trim()) chosenSize = sizePrompt.trim().toUpperCase();
    } else if (availableSizes.length === 1) {
      chosenSize = availableSizes[0];
    }

    const resolvedBarcode = resolveBarcodeSkuAndSize(item, chosenSize);
    let barcodeSku = resolvedBarcode.barcodeSku;
    const size = resolvedBarcode.size;
    const brandCodeList = (Array.isArray(item.brandCodes) ? item.brandCodes : [])
      .map((bc) => (typeof bc === 'string' ? bc : bc?.code ? `${bc.platform ? `${bc.platform}: ` : ''}${bc.code}` : ''))
      .filter(Boolean);
    if (brandCodeList.length > 0) {
      const codePrompt = window.prompt(
        `Encode SKU "${barcodeSku}" or enter a Brand Code:\n[ ${brandCodeList.join(', ')} ]\nLeave as default for internal SKU:`,
        barcodeSku
      );
      if (codePrompt === null) return;
      if (codePrompt.trim()) barcodeSku = codePrompt.trim();
    }
    const companyTitle = resolveBarcodeTitle(item);
    const barcodeSvg = generateCode128Svg(barcodeSku, 40);

    const countStr = window.prompt(`How many barcode stickers to print for SKU "${barcodeSku}" (Size: ${size})?`, "1");
    if (countStr === null) return;

    const count = parseInt(countStr, 10);
    if (isNaN(count) || count <= 0) {
      alert("Please enter a valid positive number.");
      return;
    }

    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      alert("Popup blocked! Please allow popups in your browser to print barcode stickers.");
      return;
    }
    const totalSheets = Math.ceil(count / 2);
    let sheetsHtml = '';
    
    for (let i = 0; i < totalSheets; i++) {
      const idx2 = i * 2 + 1;
      
      const sticker1Html = `
        <div class="sticker">
          <div class="title">${companyTitle}</div>
          <div class="barcode-container">
            ${barcodeSvg}
          </div>
          <div class="footer-row">
            <span class="sku-text">${barcodeSku}</span>
            <span class="size-text">Size: ${size}</span>
          </div>
        </div>
      `;
      
      const sticker2Html = idx2 < count 
        ? `
          <div class="sticker">
            <div class="title">${companyTitle}</div>
            <div class="barcode-container">
              ${barcodeSvg}
            </div>
            <div class="footer-row">
              <span class="sku-text">${barcodeSku}</span>
              <span class="size-text">Size: ${size}</span>
            </div>
          </div>
        `
        : `<div class="sticker" style="visibility: hidden;"></div>`;
        
      sheetsHtml += `
        <div class="sheet">
          ${sticker1Html}
          ${sticker2Html}
        </div>
      `;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Print Barcodes - ${barcodeSku}</title>
        <style>
          @page { size: 100mm 25mm; margin: 0; }
          body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: white; color: black; }
          .sheet { display: flex; width: 100mm; height: 25mm; box-sizing: border-box; overflow: hidden; page-break-after: always; }
          .sheet:last-child { page-break-after: avoid; }
          .sticker { flex: 1; width: 50mm; height: 25mm; box-sizing: border-box; padding: 2mm 3.5mm 1.5mm 3.5mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; overflow: hidden; }
          .title { font-size: 8.5pt; font-weight: bold; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%; letter-spacing: 0.5px; }
          .barcode-container { display: flex; align-items: center; justify-content: center; height: 12.5mm; width: 100%; max-width: 44mm; overflow: hidden; }
          .barcode-container svg { width: 100%; height: 100%; display: block; }
          .footer-row { display: flex; justify-content: space-between; align-items: center; width: 100%; font-size: 7.5pt; font-weight: 600; padding: 0 1mm; box-sizing: border-box; }
          .sku-text { font-family: monospace; font-weight: bold; font-size: 8pt; }
          .size-text { font-weight: bold; font-size: 7.5pt; }
        </style>
      </head>
      <body>
        ${sheetsHtml}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); window.close(); }, 200);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  // Thermal Barcode Label Printing with All Product Details & Images
  const handlePrintBarcodes = (targetItems) => {
    const printList = Array.isArray(targetItems) ? targetItems : [targetItems];
    if (printList.length === 0) {
      alert("No products available to print barcodes.");
      return;
    }

    const countStr = window.prompt(
      `Print Barcode Labels:\nHow many copies per product sticker?`,
      "1"
    );
    if (countStr === null) return;

    const count = parseInt(countStr, 10);
    if (isNaN(count) || count <= 0) {
      alert("Please enter a valid positive number.");
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=750');
    let stickersHtml = '';

    printList.forEach((item) => {
      const sku = item.skuCode || 'NO-SKU';
      const name = item.description || 'Unnamed Product';
      const category = item.categoryName || 'General';
      const brand = item.brand || 'ANOUK';
      const size = resolveItemSize(item, sku);
      const price = item.price ? `Rs. ${item.price.toFixed(2)}` : (item.basePrice ? `Rs. ${item.basePrice.toFixed(2)}` : 'Rs. 0.00');
      const imgUrl = item.imageUrl || '';
      const barcodeSvg = generateCode128Svg(sku, 35);

      for (let c = 0; c < count; c++) {
        stickersHtml += `
          <div class="sticker-card">
            <div class="sticker-header">
              <span class="brand-title">${brand.toUpperCase()}</span>
              <span class="price-tag">${price}</span>
            </div>
            <div class="sticker-body">
              ${imgUrl ? `<img src="${imgUrl}" class="item-thumb" onError="this.style.display='none'" />` : '<div class="item-thumb-placeholder">NO IMG</div>'}
              <div class="item-info">
                <div class="item-name">${name}</div>
                <div class="item-meta">Category: ${category}</div>
                <div class="item-details">
                  <span class="size-badge">SIZE: <b>${size}</b></span>
                </div>
              </div>
            </div>
            <div class="barcode-container">
              ${barcodeSvg}
            </div>
            <div class="sku-footer">${sku}</div>
          </div>
        `;
      }
    });

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Print Product Barcodes - EON</title>
        <style>
          @page { size: A4; margin: 8mm; }
          body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: #fff;
            color: #0f172a;
          }
          .no-print {
            padding: 12px;
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
            text-align: center;
            position: sticky;
            top: 0;
            z-index: 100;
          }
          .print-btn {
            padding: 10px 24px;
            font-size: 14px;
            font-weight: 700;
            background: #059669;
            color: #fff;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            box-shadow: 0 4px 12px rgba(5, 150, 105, 0.3);
          }
          .label-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 6mm;
            padding: 4mm;
          }
          .sticker-card {
            border: 1.5px solid #0f172a;
            border-radius: 8px;
            padding: 8px 12px;
            box-sizing: border-box;
            background: #fff;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            page-break-inside: avoid;
            height: 50mm;
          }
          .sticker-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 4px;
            margin-bottom: 6px;
          }
          .brand-title {
            font-size: 9.5pt;
            font-weight: 800;
            letter-spacing: 0.05em;
            color: #0f172a;
          }
          .price-tag {
            font-size: 9.5pt;
            font-weight: 800;
            color: #059669;
          }
          .sticker-body {
            display: flex;
            gap: 10px;
            align-items: center;
            margin-bottom: 4px;
          }
          .item-thumb {
            width: 42px;
            height: 42px;
            object-fit: cover;
            border-radius: 6px;
            border: 1px solid #cbd5e1;
            flex-shrink: 0;
          }
          .item-thumb-placeholder {
            width: 42px;
            height: 42px;
            border-radius: 6px;
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 7pt;
            font-weight: bold;
            color: #94a3b8;
            flex-shrink: 0;
          }
          .item-info {
            flex: 1;
            min-width: 0;
          }
          .item-name {
            font-size: 9pt;
            font-weight: 700;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            color: #0f172a;
          }
          .item-meta {
            font-size: 7.5pt;
            color: #64748b;
            margin-top: 1px;
          }
          .item-details {
            font-size: 7.5pt;
            color: #475569;
            margin-top: 3px;
          }
          .size-badge {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            padding: 1px 5px;
            border-radius: 4px;
            font-size: 7.5pt;
            color: #0f172a;
          }
          .barcode-container {
            display: flex;
            align-items: center;
            justify-content: center;
            height: 12mm;
            width: 100%;
            margin-top: 2px;
          }
          .barcode-container svg {
            max-width: 100%;
            height: 11mm;
          }
          .sku-footer {
            text-align: center;
            font-family: monospace;
            font-size: 9pt;
            font-weight: 800;
            letter-spacing: 0.08em;
            color: #0f172a;
            margin-top: 1px;
          }
          @media print {
            .no-print { display: none !important; }
            body { background: white; }
          }
        </style>
      </head>
      <body>
        <div class="no-print">
          <button class="print-btn" onclick="window.print()">🖨️ Print All Labels Now</button>
        </div>
        <div class="label-grid">
          ${stickersHtml}
        </div>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className="glass-panel" style={styles.gridPanel}>
      {/* Control Header */}
      <div className="catalog-control-header" style={{
        ...styles.controlHeader,
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'nowrap',
        alignItems: 'center',
        justify: 'space-between',
        padding: '0.45rem 0.85rem',
        borderRadius: '12px',
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
        gap: '0.5rem',
        overflowX: 'auto',
        whiteSpace: 'nowrap'
      }}>
        <div className="catalog-left-controls" style={{ ...styles.leftControls, flexShrink: 0, flexWrap: 'nowrap' }}>
          <div className="catalog-search-box" style={{ ...styles.searchBox, minWidth: '180px', maxWidth: '240px' }}>
            <Search size={14} color="#64748b" style={styles.searchIcon} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search catalog by SKU, name..."
              style={styles.searchInput}
            />
          </div>

          <div className="catalog-filter-box" style={styles.filterBox}>
            <SlidersHorizontal size={14} color="#059669" />
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value)}
              style={styles.selectInput}
            >
              {sizes.map((s, idx) => (
                <option key={idx} value={s}>{s === 'All' ? 'All Sizes' : `Size ${s}`}</option>
              ))}
            </select>
          </div>

          <div className="catalog-filter-box" style={styles.filterBox}>
            <Building2 size={14} color="#059669" />
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              style={styles.selectInput}
            >
              {allBrands.map((b, idx) => (
                <option key={idx} value={b}>{b === 'All' ? 'All Brands' : b}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="catalog-action-group" style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexShrink: 0, flexWrap: 'nowrap' }}>
          <button onClick={onAdd} className="btn-success" style={{ ...styles.primaryAddBtn, padding: '0.45rem 0.85rem' }}>
            <Plus size={14} />
            <span>+ Add Product</span>
          </button>
        </div>
      </div>

      {/* Table Container */}
      <div className="table-container data-table-container" style={{ ...styles.tableWrap, overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
        {filteredItems.length === 0 ? (
          <div style={styles.emptyTable}>
            <p style={{ margin: '0 0 12px 0' }}>No products match your filters.</p>
            {onSync && (
              <button
                type="button"
                onClick={onSync}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={14} />
                <span>Sync Products from Store Inventory</span>
              </button>
            )}
          </div>
        ) : (
          <table className="data-table" style={{ ...styles.table, minWidth: '820px', width: '100%' }}>
            <thead>
              <tr>
                <MasterCheckboxTh
                  allSelected={filteredItems.length > 0 && filteredItems.every(i => !!selectedItemMap[i._id])}
                  someSelected={filteredItems.some(i => !!selectedItemMap[i._id])}
                  onToggleAll={e => {
                    if (e.target.checked) {
                      setSelectedItemMap(filteredItems.reduce((acc, it) => { acc[it._id] = true; return acc; }, {}));
                    } else {
                      setSelectedItemMap({});
                    }
                  }}
                  totalCount={filteredItems.length}
                />
                <ErpTh columnKey="description" sortState={{ columnKey: sortField, order: sortOrder }} onSortChange={({ columnKey, order }) => { setSortField(columnKey); setSortOrder(order || 'asc'); }}>PRODUCT DETAILS</ErpTh>
                <ErpTh columnKey="skuCode" sortState={{ columnKey: sortField, order: sortOrder }} onSortChange={({ columnKey, order }) => { setSortField(columnKey); setSortOrder(order || 'asc'); }}>SKU CODE</ErpTh>
                <ErpTh columnKey="brand" sortState={{ columnKey: sortField, order: sortOrder }} onSortChange={({ columnKey, order }) => { setSortField(columnKey); setSortOrder(order || 'asc'); }}>BRAND</ErpTh>
                <ErpTh hideSort>SIZES</ErpTh>
                <ErpTh columnKey="basePrice" sortState={{ columnKey: sortField, order: sortOrder }} onSortChange={({ columnKey, order }) => { setSortField(columnKey); setSortOrder(order || 'asc'); }} align="right">BASE PRICE</ErpTh>
                <ErpTh columnKey="price" sortState={{ columnKey: sortField, order: sortOrder }} onSortChange={({ columnKey, order }) => { setSortField(columnKey); setSortOrder(order || 'asc'); }} align="right">PRICE</ErpTh>
                <ErpTh hideSort align="center">LIVE STOCK</ErpTh>
                <ErpTh hideSort align="center">ACTIONS</ErpTh>
              </tr>
            </thead>
            <tbody>
              {filteredItems.slice((Math.min(catalogPage, Math.max(1, Math.ceil(filteredItems.length / 50))) - 1) * 50, Math.min(catalogPage, Math.max(1, Math.ceil(filteredItems.length / 50))) * 50).map((item) => {
                const isSelected = !!selectedItemMap[item._id];
                // Determine snapshot stock if available
                const snapStock = item.inventorySnapshots?.inventory;
                const hasSnapshot = snapStock !== undefined && snapStock !== null;
                
                let stockClass = 'badge-success';
                let stockLabel = hasSnapshot ? `${snapStock} Units` : 'No Live Sync';
                if (hasSnapshot && snapStock === 0) {
                  stockClass = 'badge-danger';
                  stockLabel = '0 Units (Out of Stock)';
                } else if (hasSnapshot && snapStock <= 5) {
                  stockClass = 'badge-warning';
                  stockLabel = `${snapStock} Units (Low Stock)`;
                }

                return (
                  <tr key={item._id} style={{ background: getRowHighlightStyle(isSelected) }}>
                    <RowCheckboxTd
                      checked={isSelected}
                      onChange={e => {
                        setSelectedItemMap(prev => {
                          const next = { ...prev };
                          if (e.target.checked) next[item._id] = true;
                          else delete next[item._id];
                          return next;
                        });
                      }}
                    />
                    <td>
                      <div style={styles.itemCell}>
                        <SmartThumbnail
                          src={item.imageUrl}
                          sku={item.skuCode}
                          identifiers={[
                            item.skuCode,
                            ...(Array.isArray(item.brandCodes) ? item.brandCodes.map(bc => typeof bc === 'object' ? bc.code : bc) : []),
                            item.description
                          ].filter(Boolean)}
                          alt={item.description || item.skuCode || 'Product'}
                          title={item.description && item.description !== 'Unnamed Product' ? item.description : (item.skuCode || 'Product')}
                          size="md"
                          aspectRatio="1:1"
                          category="catalog"
                          metadata={{
                            SKU: item.skuCode,
                            Category: item.categoryName || 'KURTA SET',
                            Stock: stockLabel
                          }}
                        />
                        <div>
                          <div style={styles.itemName}>
                            {item.description || 'Unnamed Product'}
                            {item.enabled === false && (
                              <span style={{ marginLeft: '6px', fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: '4px', background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca' }}>
                                Inactive
                              </span>
                            )}
                          </div>
                          <div style={styles.itemMeta}>
                            Category: {item.categoryName || 'KURTA SET'}
                            {Array.isArray(item.color) && item.color.length > 0 ? ` · Color: ${item.color.join(', ')}` : ''}
                            {item.designName ? ` · Design: ${item.designName}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span style={styles.skuBadge}>{item.skuCode}</span>
                      {Array.isArray(item.brandCodes) && item.brandCodes.length > 0 && (
                        <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', marginTop: '4px' }}>
                          {item.brandCodes.map((bc, bIdx) => (
                            <span key={bIdx} style={{ fontSize: '0.68rem', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '1px 5px', fontWeight: 600 }}>
                              {typeof bc === 'string' ? bc : `${bc.brand ? bc.brand + ': ' : ''}${bc.code}`}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <span style={styles.brandBadge}>{item.brand || 'ANOUK'}</span>
                    </td>
                    <td>
                      {Array.isArray(item.size) ? (
                        <div style={styles.sizeWrap}>
                          {item.size.map((sz, i) => (
                            <span key={i} style={styles.sizeBadge}>{sz}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={styles.sizeBadge}>{item.size || 'N/A'}</span>
                      )}
                    </td>
                    <td>Rs. {(item.basePrice || 0).toFixed(2)}</td>
                    <td style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                      Rs. {(item.price || 0).toFixed(2)}
                    </td>
                    <td className="text-center">
                      <span className={`badge ${stockClass}`}>
                        {stockLabel}
                      </span>
                    </td>
                    <td className="text-center">
                      <div style={styles.actionGroup}>
                        <button
                          onClick={() => printStockBarcode(item)}
                          className="btn-icon"
                          title="Print Stock Barcode Sticker"
                          style={{ color: '#2563eb' }}
                        >
                          <Printer size={15} />
                        </button>
                        <button
                          onClick={() => onEdit(item)}
                          className="btn-icon"
                          title="Edit Product Details"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => onDelete(item._id)}
                          className="btn-icon"
                          style={styles.trashBtn}
                          title="Delete Product"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {filteredItems.length > 50 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', padding: '0.75rem 1rem', borderTop: '1px solid var(--border-light)' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Showing {((Math.min(catalogPage, Math.max(1, Math.ceil(filteredItems.length / 50))) - 1) * 50) + 1}–{Math.min(filteredItems.length, Math.min(catalogPage, Math.max(1, Math.ceil(filteredItems.length / 50))) * 50)} of {filteredItems.length} products
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button type="button" className="btn-secondary" disabled={catalogPage <= 1} onClick={() => setCatalogPage(p => Math.max(1, p - 1))} style={{ padding: '4px 10px', fontSize: '0.78rem' }}>Prev</button>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, padding: '0 6px' }}>Page {Math.min(catalogPage, Math.max(1, Math.ceil(filteredItems.length / 50)))} / {Math.max(1, Math.ceil(filteredItems.length / 50))}</span>
              <button type="button" className="btn-secondary" disabled={catalogPage >= Math.max(1, Math.ceil(filteredItems.length / 50))} onClick={() => setCatalogPage(p => Math.min(Math.max(1, Math.ceil(filteredItems.length / 50)), p + 1))} style={{ padding: '4px 10px', fontSize: '0.78rem' }}>Next</button>
            </div>
          </div>
        )}
      </div>

      {/* Brand Manager Modal */}
      {showBrandManager && (
        <BrandManagerModal
          existingBrands={sortedCatalogBrands || []}
          customBrands={customBrands || []}
          onAddBrand={handleAddBrand}
          onDeleteBrand={handleDeleteBrand}
          onClose={handleCloseBrandManager}
        />
      )}
    </div>
  );
}

// Inject Responsive Mobile & Laptop CSS Styles
if (typeof document !== 'undefined') {
  const styleElId = 'product-catalog-grid-responsive-style';
  if (!document.getElementById(styleElId)) {
    const styleEl = document.createElement('style');
    styleEl.id = styleElId;
    styleEl.innerHTML = `
      @media (max-width: 1200px) {
        .catalog-control-header {
          flex-direction: column !important;
          align-items: stretch !important;
          gap: 0.85rem !important;
        }
        .catalog-left-controls {
          width: 100% !important;
          flex-wrap: wrap !important;
          justify-content: flex-start !important;
        }
        .catalog-search-box {
          flex: 1 !important;
          min-width: 220px !important;
        }
        .catalog-action-group {
          width: 100% !important;
          justify-content: flex-start !important;
        }
      }

      @media (max-width: 768px) {
        .catalog-control-header {
          flex-direction: column !important;
          align-items: stretch !important;
          gap: 0.75rem !important;
        }
        .catalog-left-controls {
          display: grid !important;
          grid-template-columns: 1fr 1fr !important;
          gap: 0.5rem !important;
          width: 100% !important;
        }
        .catalog-search-box {
          grid-column: span 2 !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .catalog-filter-box {
          width: 100% !important;
          justify-content: space-between !important;
        }
        .catalog-filter-box select {
          flex: 1 !important;
          width: 100% !important;
        }
        .catalog-action-group {
          width: 100% !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 0.5rem !important;
        }
        .catalog-action-group button {
          width: 100% !important;
          justify-content: center !important;
          font-size: 0.8rem !important;
          padding: 0.6rem 0.5rem !important;
        }
        .data-table-container {
          overflow-x: auto !important;
          -webkit-overflow-scrolling: touch !important;
        }
      }
    `;
    document.head.appendChild(styleEl);
  }
}

const styles = {
  gridPanel: {
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.2rem',
    minHeight: '450px',
  },
  controlHeader: {
    display: 'flex',
    flexDirection: 'row',
    justify: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'nowrap',
    overflowX: 'auto',
    whiteSpace: 'nowrap',
  },
  leftControls: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    flexWrap: 'nowrap',
  },
  searchBox: {
    position: 'relative',
    width: '260px',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
  },
  searchIcon: {
    position: 'absolute',
    left: '0.75rem',
    pointerEvents: 'none',
  },
  searchInput: {
    width: '100%',
    padding: '0.55rem 0.75rem 0.55rem 2.2rem',
    borderRadius: '8px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontSize: '0.85rem',
    fontWeight: '500',
    outline: 'none',
    boxSizing: 'border-box',
  },
  filterBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    backgroundColor: '#ffffff',
    border: '1px solid #cbd5e1',
    padding: '0 0.65rem',
    borderRadius: '8px',
    height: '38px',
    boxSizing: 'border-box',
    flexShrink: 0,
  },
  selectInput: {
    border: 'none',
    backgroundColor: 'transparent',
    padding: '0.4rem 0.2rem',
    fontSize: '0.85rem',
    fontWeight: '600',
    color: '#0f172a',
    outline: 'none',
    cursor: 'pointer',
  },
  addBtn: {
    padding: '0.55rem 1rem',
    borderRadius: '8px',
    fontSize: '0.825rem',
    fontWeight: '700',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    boxSizing: 'border-box',
    height: '38px',
  },
  primaryAddBtn: {
    padding: '0.55rem 1.25rem',
    borderRadius: '8px',
    border: 'none',
    backgroundColor: '#059669',
    color: '#ffffff',
    fontSize: '0.85rem',
    fontWeight: '700',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    height: '38px',
    boxShadow: '0 4px 6px -1px rgba(5, 150, 105, 0.3)',
  },
  tableWrap: {
    flex: 1,
  },
  emptyTable: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4rem 1rem',
    textAlign: 'center',
  },
  thSort: {
    cursor: 'pointer',
    userSelect: 'none',
  },
  itemCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  itemImgWrapper: {
    width: '38px',
    height: '38px',
    borderRadius: '8px',
    overflow: 'hidden',
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border-light)',
    flexShrink: 0,
    position: 'relative',
  },
  itemImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  imgPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.9rem',
    fontWeight: '600',
    color: 'var(--primary)',
    background: 'rgba(6, 182, 212, 0.1)',
  },
  itemName: {
    fontWeight: '500',
    color: 'var(--text-primary)',
  },
  itemMeta: {
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    marginTop: '2px',
  },
  skuText: {
    fontFamily: 'monospace',
    fontSize: '0.8rem',
    color: 'var(--primary)',
    background: 'rgba(6, 182, 212, 0.05)',
    padding: '0.15rem 0.4rem',
    borderRadius: '4px',
    border: '1px solid rgba(6, 182, 212, 0.1)',
  },
  sizeBadge: {
    fontSize: '0.8rem',
    fontWeight: '600',
    color: 'var(--text-primary)',
    background: 'rgba(255, 255, 255, 0.06)',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
    border: '1px solid var(--border-light)',
  },
  actionsCell: {
    display: 'flex',
    gap: '0.4rem',
    justifyContent: 'center',
  },
  trashBtn: {
    color: '#fca5a5',
    borderColor: 'rgba(239, 68, 68, 0.1)',
  },
};

if (typeof document !== 'undefined') {
  const styleElId = 'catalog-grid-responsive-style';
  if (!document.getElementById(styleElId)) {
    const styleEl = document.createElement('style');
    styleEl.id = styleElId;
    styleEl.innerHTML = `
      @media (max-width: 768px) {
        .catalog-control-header {
          flex-direction: column !important;
          align-items: stretch !important;
          gap: 0.65rem !important;
          padding: 0.85rem !important;
        }
        .catalog-left-controls {
          flex-direction: column !important;
          width: 100% !important;
          gap: 0.5rem !important;
        }
        .catalog-search-box {
          width: 100% !important;
        }
        .catalog-filter-box {
          width: 100% !important;
        }
        .catalog-action-group {
          display: grid !important;
          grid-template-columns: repeat(2, 1fr) !important;
          width: 100% !important;
          gap: 0.5rem !important;
        }
        .catalog-action-group button {
          width: 100% !important;
          justify-content: center !important;
          box-sizing: border-box !important;
        }
      }
    `;
    document.head.appendChild(styleEl);
  }
}

