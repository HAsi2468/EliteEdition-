import { api, extractErrorMessage } from '../api';
import { matchSkuOrBrandCode } from '../utils/skuHelper';
import { triggerGlobalDataRefresh } from '../components/NotificationToast';
import { triggerEliteAlert, triggerEliteConfirm } from '../components/EliteModalDialog';

/**
 * Custom ViewModel Hook: Inventory & Product Catalog CRUD Actions
 * Separates API mutations, catalog auto-registration, approval notifications,
 * and optimistic updates away from the top-level App shell.
 */
export function useInventoryMutations({
  activeTab,
  catalogItems,
  setCatalogItems,
  setItems,
  editingItem,
  setEditingItem,
  setIsFormOpen,
  setIsBulkInwardOpen,
  setIsStockOutOpen,
  setStockOutItem,
  setLoading,
  fetchData,
  restoreSavedScrollPos,
}) {
  const handleSyncCatalog = async () => {
    setLoading(true);
    try {
      const res = await api.syncMissingProducts();
      triggerEliteAlert('Catalog Sync', res.message || 'Product catalog sync triggered successfully!', 'success');
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Catalog Sync Error', extractErrorMessage(err, 'Failed to sync catalog.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const ensureSkuSavedToCatalog = async (itemOrData) => {
    try {
      const skuCode = (itemOrData.skuCode || '').trim();
      if (!skuCode) return;

      const existsInCatalog = catalogItems.some((c) =>
        (c.skuCode && c.skuCode.trim().toLowerCase() === skuCode.toLowerCase()) ||
        matchSkuOrBrandCode(c, skuCode)
      );

      if (!existsInCatalog) {
        const catPayload = {
          skuCode,
          description: itemOrData.itemName || itemOrData.description || skuCode,
          brand: itemOrData.party || itemOrData.brand || 'ELITE EDITION',
          size: itemOrData.size || '',
          basePrice: Number(itemOrData.purchasePrice ?? itemOrData.basePrice) || 0.0,
          price: Number(itemOrData.salePrice ?? itemOrData.price) || 0.0,
          imageUrl: itemOrData.imageUrl || '',
          categoryName: itemOrData.categoryName || 'KURTA SET',
          hsnCode: itemOrData.hsnCode || '',
          brandCodes: itemOrData.brandCodes || [],
        };
        const newCat = await api.createProductCatalog(catPayload).catch(() => null);
        if (newCat) {
          setCatalogItems((prev) => [newCat, ...prev]);
        }
      }
    } catch (e) {
      console.warn('ensureSkuSavedToCatalog error:', e);
    }
  };

  const handleAddSubmit = async (formData) => {
    setLoading(true);
    try {
      const payload = {
        skuCode: formData.skuCode,
        description: formData.itemName || formData.description || formData.skuCode,
        brand: formData.party || formData.brand || 'ELITE EDITION',
        size: formData.size,
        basePrice: Number(formData.purchasePrice ?? formData.basePrice) || 0.0,
        price: Number(formData.salePrice ?? formData.price) || 0.0,
        imageUrl: formData.imageUrl || '',
        categoryName: formData.categoryName || 'KURTA SET',
        hsnCode: formData.hsnCode || '',
        brandCodes: formData.brandCodes || [],
      };
      const newProduct = await api.createProductCatalog(payload);
      if (newProduct) {
        setCatalogItems((prev) => [
          newProduct,
          ...prev.filter((c) => c._id !== newProduct._id && c.skuCode !== newProduct.skuCode),
        ]);
      }
      setIsFormOpen(false);
      triggerGlobalDataRefresh();
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Creation Error', extractErrorMessage(err, 'Failed to create product in catalog.'), 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleEditSubmit = async (formData) => {
    if (!editingItem || !editingItem._id) return;
    setLoading(true);
    try {
      const isCatalog =
        activeTab === 'catalog' ||
        catalogItems.some((c) => c._id === editingItem._id) ||
        'basePrice' in editingItem;
      if (isCatalog) {
        const payload = {
          skuCode: formData.skuCode,
          description: formData.itemName || formData.description,
          brand: formData.party || formData.brand,
          size: formData.size,
          basePrice: formData.purchasePrice ?? formData.basePrice,
          price: formData.salePrice ?? formData.price,
          imageUrl: formData.imageUrl,
          categoryName: formData.categoryName || '',
          hsnCode: formData.hsnCode || '',
          brandCodes: formData.brandCodes || [],
        };
        const res = await api.updateProductCatalog(editingItem._id, payload);
        if (res?.requiresApproval) {
          setIsFormOpen(false);
          setEditingItem(null);
          triggerEliteAlert('Sent for Approval', 'Catalog update sent for Admin approval.', 'info');
          return;
        }
      } else {
        const res = await api.updateInventory(editingItem._id, formData);
        if (res?.requiresApproval) {
          setIsFormOpen(false);
          setEditingItem(null);
          triggerEliteAlert('Sent for Approval', 'Inventory update sent for Admin approval.', 'info');
          return;
        }
        const updatedDoc = res?.data || res;
        if (updatedDoc && updatedDoc._id) {
          setItems((prev) => prev.map((item) => (item._id === editingItem._id ? { ...item, ...updatedDoc } : item)));
        }
      }
      setIsFormOpen(false);
      setEditingItem(null);
      triggerGlobalDataRefresh();
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Update Error', extractErrorMessage(err, 'Failed to update item.'), 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleDeleteItem = async (id) => {
    const isCatalog = activeTab === 'catalog' || catalogItems.some((c) => c._id === id);
    if (isCatalog) {
      const confirmed = await triggerEliteConfirm({
        title: 'Delete Catalog Product',
        message: 'Are you sure you want to delete this product from the catalog?',
        confirmText: 'Delete Product',
        cancelText: 'Cancel',
        type: 'danger',
      });
      if (!confirmed) return;

      setLoading(true);
      try {
        const res = await api.deleteProductCatalog(id);
        if (res?.requiresApproval) {
          triggerEliteAlert('Sent for Approval', 'Catalog delete request sent for Admin approval.', 'info');
          return;
        }
        setCatalogItems((prev) => prev.filter((item) => item._id !== id && item.id !== id));
        triggerGlobalDataRefresh();
        await fetchData();
      } catch (err) {
        triggerEliteAlert('Delete Error', extractErrorMessage(err, 'Failed to delete product from catalog.'), 'error');
      } finally {
        setLoading(false);
        restoreSavedScrollPos();
      }
    } else {
      const confirmed = await triggerEliteConfirm({
        title: 'Delete Inventory Item',
        message: 'Are you sure you want to delete this inventory item?',
        confirmText: 'Delete Item',
        cancelText: 'Cancel',
        type: 'danger',
      });
      if (!confirmed) return;

      setLoading(true);
      try {
        const res = await api.deleteInventory(id);
        if (res?.requiresApproval) {
          triggerEliteAlert('Sent for Approval', 'Inventory delete request sent for Admin approval.', 'info');
          return;
        }
        setItems((prev) => prev.filter((item) => item._id !== id));
        triggerGlobalDataRefresh();
        await fetchData();
      } catch (err) {
        triggerEliteAlert('Delete Error', extractErrorMessage(err, 'Failed to delete inventory item.'), 'error');
      } finally {
        setLoading(false);
        restoreSavedScrollPos();
      }
    }
  };

  const handleQuickStockUpdate = async (id, newStock) => {
    try {
      const res = await api.updateInventory(id, { currentlyAvailableStock: newStock });
      if (res?.requiresApproval) {
        triggerEliteAlert('Sent for Approval', 'Stock adjustment sent for Admin approval.', 'info');
        return;
      }
      setItems((prev) => prev.map((item) => (item._id === id ? { ...item, currentlyAvailableStock: newStock } : item)));
      triggerGlobalDataRefresh();
    } catch (err) {
      console.error('Failed to update stock:', err);
      triggerEliteAlert('Stock Update Failed', extractErrorMessage(err, 'Failed to update stock level.'), 'error');
    }
  };

  const handleBulkInwardSubmit = async (parsedItems) => {
    setLoading(true);
    try {
      if (Array.isArray(parsedItems)) {
        for (const item of parsedItems) {
          await ensureSkuSavedToCatalog(item);
        }
      }
      const res = await api.bulkInward(parsedItems);
      if (res?.requiresApproval) {
        setIsBulkInwardOpen(false);
        triggerEliteAlert('Sent for Approval', 'Bulk inward submitted for Admin approval.', 'info');
        return;
      }
      setIsBulkInwardOpen(false);
      triggerGlobalDataRefresh();
      await fetchData();
      triggerEliteAlert('Bulk Inward Complete', res.message || 'Bulk inward completed successfully!', 'success');
    } catch (err) {
      triggerEliteAlert('Bulk Inward Error', extractErrorMessage(err, 'Failed to process bulk inward.'), 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleStockOutSubmit = async (payload) => {
    setLoading(true);
    try {
      const res = await api.createStockOut(payload);
      if (res?.requiresApproval) {
        setIsStockOutOpen(false);
        setStockOutItem(null);
        triggerEliteAlert('Sent for Approval', 'Outward dispatch sent for Admin approval.', 'info');
        return;
      }
      setIsStockOutOpen(false);
      setStockOutItem(null);
      triggerGlobalDataRefresh();
      await fetchData();
      triggerEliteAlert('Outward Complete', 'Outward dispatch completed successfully!', 'success');
    } catch (err) {
      triggerEliteAlert('Outward Error', extractErrorMessage(err, 'Failed to submit outward transaction.'), 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  return {
    handleSyncCatalog,
    ensureSkuSavedToCatalog,
    handleAddSubmit,
    handleEditSubmit,
    handleDeleteItem,
    handleQuickStockUpdate,
    handleBulkInwardSubmit,
    handleStockOutSubmit,
  };
}
