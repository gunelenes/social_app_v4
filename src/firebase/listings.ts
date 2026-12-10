import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";
import { normalizeTr } from "../utils/names";

export type ListingStatus = "active" | "sold";

/** Eski ilanlarda `status` alanı yok: aktif sayılır. */
export const listingStatus = (item: any): ListingStatus =>
  item?.status === "sold" ? "sold" : "active";

export const isSold = (item: any) => listingStatus(item) === "sold";

/** İlanı satıldı olarak işaretler ya da tekrar satışa çıkarır (yalnızca sahibi; kural denetler). */
export async function setListingStatus(listingId: string, status: ListingStatus) {
  await updateDoc(doc(db, "listings", listingId), {
    status,
    sold_at: status === "sold" ? serverTimestamp() : null,
  });
}

/** Aramada kullanılan, büyük/küçük harf ve Türkçe karakter duyarsız metin (başlık + açıklama). */
export const listingSearchText = (item: any): string =>
  normalizeTr(`${item?.shortText ?? ""} ${item?.longText ?? ""}`);
