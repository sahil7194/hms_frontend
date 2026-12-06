import { fromDmy } from '../../../shared/util/format';

/** Timestamp YYYY-MM-DDTHH:mm:ss → DD-MM-YYYY */
export const isoDate = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—');

/** Whole days from today until a DD-MM-YYYY date (negative once past). */
export const daysUntil = (dmy: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((fromDmy(dmy).getTime() - today.getTime()) / 86_400_000);
};

/** Save a blob as a file download. */
export const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
