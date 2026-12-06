import { HttpParams } from '@angular/common/http';

/** Query params from a filter object, skipping empty values. */
export function toParams(f: object): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(f)) if (v !== '' && v != null) params = params.set(k, String(v));
  return params;
}
