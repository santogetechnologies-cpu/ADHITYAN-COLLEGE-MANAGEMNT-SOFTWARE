import { useState, useEffect, useCallback } from 'react';
import {
  institutionContactService,
  InstitutionContactsConfig,
  EMPTY_INSTITUTION_CONTACTS,
} from '@/services/institutionContactService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

export function useInstitutionContacts() {
  const [contacts, setContacts] = useState<InstitutionContactsConfig>(EMPTY_INSTITUTION_CONTACTS);
  const [loading, setLoading] = useState(true);

  const loadContacts = useCallback(async (force = false) => {
    try {
      const data = await institutionContactService.getContacts(force);
      setContacts(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContacts(false);
  }, [loadContacts]);

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: () => {
      institutionContactService.invalidateCache();
      void loadContacts(true);
    },
    onReconnect: () => {
      institutionContactService.invalidateCache();
      void loadContacts(true);
    },
  });

  useEffect(() => {
    const onUpdated = () => {
      institutionContactService.invalidateCache();
      void loadContacts(true);
    };
    window.addEventListener('institution_contacts_updated', onUpdated);
    return () => window.removeEventListener('institution_contacts_updated', onUpdated);
  }, [loadContacts]);

  return { contacts, loading, refresh: () => loadContacts(true) };
}
