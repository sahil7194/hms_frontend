export type MedicineForm = 'tablet' | 'capsule' | 'syrup' | 'injection' | 'ointment' | 'drops' | 'inhaler' | 'other';

export interface MedicineInput {
  name: string;
  generic_name: string | null;
  form: MedicineForm;
  strength: string | null;
  default_dosage: string | null;
  default_frequency: string | null;
  default_duration_days: number | null;
  is_active: boolean;
}

export interface Medicine extends MedicineInput {
  id: number;
  created_at: string;
  updated_at: string;
}
