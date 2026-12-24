import { MockRoute } from '../kit';
import { APPOINTMENT_MOCKS } from './appointments.mock';
import { CONSULTATION_MOCKS } from './consultations.mock';
import { DOCTOR_MOCKS } from './doctors.mock';
import { MEDICINE_MOCKS } from './medicines.mock';
import { PATIENT_MOCKS } from './patients.mock';
import { QUEUE_MOCKS } from './queue.mock';

/**
 * Modules the backend does not have yet. When one ships, delete its file and its line here: requests
 * without a handler go to the real API. First match wins, so put specific patterns before generic ones.
 */
export const MOCK_ROUTES: MockRoute[] = [
  ...QUEUE_MOCKS,
  ...DOCTOR_MOCKS,
  ...APPOINTMENT_MOCKS,
  ...PATIENT_MOCKS,
  ...CONSULTATION_MOCKS,
  ...MEDICINE_MOCKS,
];
