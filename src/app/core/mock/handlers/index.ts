import { MockRoute } from '../kit';
import { APPOINTMENT_MOCKS } from './appointments.mock';
import { AUTH_MOCKS } from './auth.mock';
import { BILLING_MOCKS } from './billing.mock';
import { CONSULTATION_MOCKS } from './consultations.mock';
import { DASHBOARD_MOCKS } from './dashboard.mock';
import { DOCTOR_MOCKS } from './doctors.mock';
import { MEDICINE_MOCKS } from './medicines.mock';
import { PATIENT_MOCKS } from './patients.mock';
import { PLATFORM_MOCKS } from './platform.mock';
import { PLATFORM_ACCESS_MOCKS } from './platform-access.mock';
import { PLATFORM_BILLING_MOCKS } from './platform-billing.mock';
import { QUEUE_MOCKS } from './queue.mock';
import { SETTINGS_MOCKS } from './settings.mock';
import { USER_MOCKS } from './users.mock';

/** First match wins, so put specific patterns before generic ones inside each file. */
export const MOCK_ROUTES: MockRoute[] = [
  ...AUTH_MOCKS,
  ...PLATFORM_MOCKS,
  ...PLATFORM_BILLING_MOCKS,
  ...PLATFORM_ACCESS_MOCKS,
  ...QUEUE_MOCKS,
  ...DOCTOR_MOCKS,
  ...APPOINTMENT_MOCKS,
  ...PATIENT_MOCKS,
  ...CONSULTATION_MOCKS,
  ...MEDICINE_MOCKS,
  ...SETTINGS_MOCKS,
  ...USER_MOCKS,
  ...BILLING_MOCKS,
  ...DASHBOARD_MOCKS,
];
