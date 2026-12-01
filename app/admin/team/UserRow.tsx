'use client';

import { useState, useTransition } from 'react';
import { setCateringLocations, setUserActive, setUserRole } from './actions';
import { ROLES, roleLabel } from '@/lib/roles';
import { locations } from '@/lib/site-data';
import { WelcomeMessage } from './WelcomeMessage';

interface Person {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  catering_locations?: string[] | null;
}

export function UserRow({
  person,
  selfId,
  senderName,
}: {
  person: Person;
  selfId: string;
  senderName: string | null;
}) {
  const [pending, startTransition] = useTransition();
  // The welcome message stays reachable here, not just right after inviting.
  const [showWelcome, setShowWelcome] = useState(false);
  const isSelf = person.id === selfId;
  const label = roleLabel(person.role);

  return (
    <div className="admin-team-person">
      <div className="admin-list-row">
        <div className="admin-list-main">
          <div className="admin-list-title">
            {person.full_name || person.email}
            {isSelf && <span className="admin-self-tag">You</span>}
          </div>
          <div className="admin-list-meta">
            {person.email} ·{' '}
            <span className={`admin-badge ${person.is_active ? 'on' : 'off'}`}>
              {person.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>
        <div className="admin-list-actions">
          {isSelf ? (
            <span className="admin-role-static">{label}</span>
          ) : (
            <>
              <button
                type="button"
                className="admin-mini"
                aria-expanded={showWelcome}
                onClick={() => setShowWelcome((s) => !s)}
              >
                {showWelcome ? 'Hide welcome' : 'Welcome message'}
              </button>
              <select
                className="admin-role-select"
                disabled={pending}
                defaultValue={person.role}
                onChange={(e) => startTransition(() => setUserRole(person.id, e.target.value))}
                aria-label="Role"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
              <button
                className={`admin-mini ${person.is_active ? 'danger' : ''}`}
                disabled={pending}
                onClick={() => startTransition(() => setUserActive(person.id, !person.is_active))}
              >
                {person.is_active ? 'Deactivate' : 'Activate'}
              </button>
            </>
          )}
        </div>
      </div>
      {person.role === 'catering_manager' && !isSelf && (
        <fieldset className="admin-catering-scope" disabled={pending}>
          <legend>Catering stores (none ticked = all)</legend>
          {locations.map((loc) => {
            const current = person.catering_locations ?? [];
            return (
              <label key={loc.id} className="admin-checkbox">
                <input
                  type="checkbox"
                  defaultChecked={current.includes(loc.id)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...current.filter((c) => c !== loc.id), loc.id]
                      : current.filter((c) => c !== loc.id);
                    startTransition(() => setCateringLocations(person.id, next));
                  }}
                />
                {loc.shortName}
              </label>
            );
          })}
        </fieldset>
      )}
      {showWelcome && (
        <WelcomeMessage
          email={person.email}
          fullName={person.full_name}
          role={person.role}
          senderName={senderName}
        />
      )}
    </div>
  );
}
