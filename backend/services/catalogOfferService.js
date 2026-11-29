import { SiteSetting } from "../models/SiteSetting.js";

export const catalogOfferKey = "catalog-offer";
export const emptyCatalogOffer = { enabled: false, percent: 0, overrides: {} };

export async function readCatalogOffer(transaction) {
  const setting = await SiteSetting.findByPk(catalogOfferKey, { transaction });
  return setting?.value ?? emptyCatalogOffer;
}

function offerPercent(offer, product) {
  return offer.enabled && product.status === "Active"
    ? offer.overrides[product.id] ?? offer.percent
    : 0;
}

export function catalogUnitPrice(offer, product, variant) {
  const regularPrice = variant?.price ?? product.salePrice ?? product.price;
  const percent = offerPercent(offer, product);
  if (!percent) return Number(regularPrice);

  const listPrice = variant ? variant.mrp ?? variant.price : product.price;
  const listPaise = Math.round(Number(listPrice) * 100);
  return Math.round(listPaise * (100 - percent) / 100) / 100;
}

export function applyCatalogOffer(offer, product) {
  if (!offerPercent(offer, product)) return product;

  const entry = typeof product.toJSON === "function" ? product.toJSON() : product;
  let variants = entry.variants;
  if (typeof variants === "string") {
    try { variants = JSON.parse(variants); } catch { variants = null; }
  }
  return {
    ...entry,
    offerPercent: offerPercent(offer, product),
    salePrice: catalogUnitPrice(offer, entry),
    variants: Array.isArray(variants) ? variants.map((variant) => ({
      ...variant,
      price: catalogUnitPrice(offer, entry, variant),
      mrp: variant.mrp ?? variant.price,
    })) : entry.variants,
  };
}
