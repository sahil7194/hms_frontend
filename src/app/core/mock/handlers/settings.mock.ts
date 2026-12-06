import { ClinicSettingsInput } from '../../models';
import { MockRoute, body, invalid, nowIso, ok, userRef } from '../kit';
import { db } from '../store';

const SLOT_OPTIONS = [5, 10, 15, 20, 30];

function validate(b: Partial<ClinicSettingsInput>): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  const p = b.patient_code_prefix;
  if (typeof p !== 'string' || !p.trim()) e['patient_code_prefix'] = ['patient code prefix is required'];
  else if (p.length > 10) e['patient_code_prefix'] = ['patient code prefix must be at most 10 characters'];
  else if (!/^[A-Za-z0-9\-/]+$/.test(p)) e['patient_code_prefix'] = ['use letters, digits, "-" or "/" only'];
  if (!SLOT_OPTIONS.includes(b.default_slot_minutes as number)) e['default_slot_minutes'] = [`default slot minutes must be one of ${SLOT_OPTIONS.join(', ')}`];
  if (b.token_reset !== 'daily_per_doctor' && b.token_reset !== 'daily_clinic') e['token_reset'] = ['token reset must be daily_per_doctor or daily_clinic'];
  if (typeof b.allow_online_booking !== 'boolean') e['allow_online_booking'] = ['allow online booking must be true or false'];
  if (typeof b.prescription_header !== 'string' || b.prescription_header.length > 500) e['prescription_header'] = ['header must be at most 500 characters'];
  if (typeof b.prescription_footer !== 'string' || b.prescription_footer.length > 300) e['prescription_footer'] = ['footer must be at most 300 characters'];
  return e;
}

/** C1 Clinic settings. */
export const SETTINGS_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/clinic\/settings$/, scope: 'clinic', permission: 'settings.view',
    handle: () => ok({ ...db.settings }, 'settings fetched'),
  },
  {
    method: 'PUT', pattern: /^\/clinic\/settings$/, scope: 'clinic', permission: 'settings.update',
    handle: ({ req, user }) => {
      const b = body<ClinicSettingsInput>(req);
      const e = validate(b);
      if (Object.keys(e).length) return invalid(e);
      Object.assign(db.settings, {
        patient_code_prefix: b.patient_code_prefix.trim(),
        default_slot_minutes: b.default_slot_minutes,
        token_reset: b.token_reset,
        allow_online_booking: b.allow_online_booking,
        prescription_header: b.prescription_header,
        prescription_footer: b.prescription_footer,
        updated_at: nowIso(),
        updated_by: userRef(user),
      });
      return ok({ ...db.settings }, 'settings updated');
    },
  },
];
