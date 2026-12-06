export type Gender = 'male' | 'female' | 'other';
/** { id, name } audit ref (created_by, updated_by, recorded_by). */
export interface UserRef {
  id: number;
  name: string;
}
