'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { API_BASE_URL } from '@/lib/config/api';
import { triggerInboxNotificationsRefresh } from '@/lib/hooks/useInboxNotifications';

let isPatched = false;

const NOTIFYING_POST_PATTERNS = [
  /\/foods\/?$/,
  /\/meals\/?$/,
  /\/consumptions\//,
  /\/challenges/,
  /\/groups\/?$/,
  /\/groups\/\d+\/(invite|menu|challenges)/,
  /\/voting\/sessions/,
  /\/menu\/\d+\/proposals/,
  /\/badges\//,
];

export function AuthFetchInterceptor() {
  useEffect(() => {
    if (isPatched || typeof window === 'undefined') return;
    isPatched = true;

    const originalFetch = window.fetch.bind(window);
    const supabase = createClient();
    const apiPrefix = API_BASE_URL.replace(/\/$/, '');

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.startsWith(apiPrefix)) {
        const headers = new Headers(
          init?.headers || (input instanceof Request ? input.headers : undefined)
        );

        if (!headers.has('Authorization')) {
          try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;
            if (token) {
              headers.set('Authorization', `Bearer ${token}`);
            }
          } catch {
            // Proceed without token if session lookup fails
          }
        }

        const method = (
          init?.method ||
          (input instanceof Request ? input.method : 'GET')
        ).toUpperCase();
        const response = await originalFetch(input, { ...init, headers });

        const isChallengeMutation =
          (method === 'PUT' || method === 'DELETE') &&
          /\/challenges\/\d+\/?$/.test(url.slice(apiPrefix.length).split('?')[0]);

        if (response.ok && (method === 'POST' || isChallengeMutation)) {
          const path = url.slice(apiPrefix.length).split('?')[0];
          if (isChallengeMutation || NOTIFYING_POST_PATTERNS.some((re) => re.test(path))) {
            triggerInboxNotificationsRefresh();
          }
        }

        return response;
      }

      return originalFetch(input, init);
    };
  }, []);

  return null;
}
