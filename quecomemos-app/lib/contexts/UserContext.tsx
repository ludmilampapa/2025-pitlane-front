"use client";
import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { API_BASE_URL } from '@/lib/config/api';

function isInvalidRefreshTokenError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = 'message' in error && typeof error.message === 'string' ? error.message.toLowerCase() : '';
  const code = 'code' in error && typeof error.code === 'string' ? error.code.toLowerCase() : '';
  return (
    code === 'refresh_token_not_found' ||
    msg.includes('refresh token not found') ||
    msg.includes('invalid refresh token')
  );
}

// Interfaces
interface UserProfile {
  id: string;
  email: string;
  username?: string;
  role: string;
}

interface UserPreferences {
  preferences: number[];
  dietaryRestrictions: number[];
  hasPreferences: boolean;
}

interface UserData {
  profile: UserProfile | null;
  preferences: UserPreferences | null;
}

interface UserContextType {
  userData: UserData;
  loading: boolean;
  error: string | null;
  updateProfile: (updates: Partial<UserProfile>) => void;
  updatePreferences: (preferences: UserPreferences) => void;
  setUsername: (username: string) => void;
}

// Crear el contexto
const UserContext = createContext<UserContextType | undefined>(undefined);

// Hook personalizado para usar el contexto
export const useUser = () => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser debe ser usado dentro de un UserProvider');
  }
  return context;
};

// Cache simple en memoria con TTL
const userDataCache = new Map<string, { data: UserData; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutos

// Props para el provider
interface UserProviderProps {
  children: ReactNode;
}

// Provider del contexto
export const UserProvider: React.FC<UserProviderProps> = ({ children }) => {
  const [userData, setUserData] = useState<UserData>({
    profile: null,
    preferences: null
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  const clearStaleLocalSession = useCallback(async () => {
    userDataCache.clear();
    setUserData({ profile: null, preferences: null });
    setError(null);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Ignore secondary signOut errors while clearing stale tokens
    }
  }, [supabase]);

  const fetchUserData = useCallback(async (forceRefresh = false) => {
    try {
      setLoading(true);
      setError(null);

      const { data: claims, error: claimsError } = await supabase.auth.getClaims();
      
      if (claimsError || !claims?.claims) {
        if (isInvalidRefreshTokenError(claimsError)) {
          await clearStaleLocalSession();
          setLoading(false);
          return;
        }
        // Check if user is in the process of signing out by checking session
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (isInvalidRefreshTokenError(sessionError)) {
          await clearStaleLocalSession();
          setLoading(false);
          return;
        }
        if (!session) {
          // User is signing out, don't show error
          setUserData({ profile: null, preferences: null });
          setLoading(false);
          return;
        }
        throw new Error('No authenticated user');
      }

      const userId = claims.claims.sub;
      const now = Date.now();
      
      // Verificar cache (saltar si forceRefresh es true)
      const cached = userDataCache.get(userId);
      if (!forceRefresh && cached && (now - cached.timestamp) < CACHE_TTL) {
        // Incluso con cache, obtener email fresco de auth ya que puede haber sido actualizado
        const { data: { user } } = await supabase.auth.getUser();
        const emailFromAuth = user?.email || '';
        
        const updatedUserData = {
          ...cached.data,
          profile: cached.data.profile ? {
            ...cached.data.profile,
            email: emailFromAuth
          } : null
        };
        
        setUserData(updatedUserData);
        setLoading(false);
        return;
      }

      // Fetch from API
      const { data: sessionData } = await supabase.auth.getSession();
      const jwt = sessionData.session?.access_token;

      if (!jwt) {
        throw new Error('No valid session found');
      }

      // Fetch profile data
      const profileResponse = await fetch(`${API_BASE_URL}/profile/${userId}`, {
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
      });

      if (!profileResponse.ok) {
        throw new Error('Failed to fetch profile');
      }

      const profileData = await profileResponse.json();
      
      // Get email from Supabase auth
      const { data: { user } } = await supabase.auth.getUser();
      const emailFromAuth = user?.email || '';
      
      // Merge profile data with email from auth
      const completeProfile: UserProfile = {
        ...profileData,
        email: emailFromAuth
      };

      // Fetch preferences data
      const preferencesResponse = await fetch(`${API_BASE_URL}/profile/${userId}/full`, {
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
      });

      if (!preferencesResponse.ok) {
        throw new Error('Failed to fetch user preferences');
      }

      const preferencesData = await preferencesResponse.json();
      
      // Extract preferences and dietary restrictions
      const preferences = preferencesData.Preference?.map((pref: { PreferenceID: number }) => pref.PreferenceID) || [];
      const dietaryRestrictions = preferencesData.DietaryRestriction?.map((dr: { DietaryRestrictionID: number }) => dr.DietaryRestrictionID) || [];
      
      // Check if user has any preferences or dietary restrictions set
      const hasPreferences = preferences.length > 0 || dietaryRestrictions.length > 0;
      
      const userPreferences: UserPreferences = {
        preferences,
        dietaryRestrictions,
        hasPreferences,
      };

      const completeUserData: UserData = {
        profile: completeProfile,
        preferences: userPreferences
      };
      
      // Actualizar cache
      userDataCache.set(userId, { 
        data: completeUserData, 
        timestamp: now 
      });
      
      setUserData(completeUserData);
    } catch (err) {
      if (isInvalidRefreshTokenError(err)) {
        await clearStaleLocalSession();
        return;
      }
      // Double-check if user is signing out before setting error
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (isInvalidRefreshTokenError(sessionError)) {
        await clearStaleLocalSession();
      } else if (!session) {
        // User is signing out, don't show error
        setUserData({ profile: null, preferences: null });
      } else {
        setError(err instanceof Error ? err.message : 'Unknown error');
        setUserData({ profile: null, preferences: null });
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, clearStaleLocalSession]);

  // Función para actualizar el perfil localmente (sin refetch)
  const updateProfile = useCallback((updates: Partial<UserProfile>) => {
    setUserData(prevData => ({
      ...prevData,
      profile: prevData.profile ? { ...prevData.profile, ...updates } : null
    }));

    // También actualizar el cache si existe
    const updateCache = async () => {
      const { data: claims } = await supabase.auth.getClaims();
      if (claims?.claims?.sub) {
        const userId = claims.claims.sub;
        const cached = userDataCache.get(userId);
        if (cached && cached.data.profile) {
          const updatedCacheData = {
            ...cached.data,
            profile: { ...cached.data.profile, ...updates }
          };
          userDataCache.set(userId, {
            data: updatedCacheData,
            timestamp: cached.timestamp
          });
        }
      }
    };
    updateCache();
  }, [supabase]);

  // Función para actualizar las preferencias localmente (sin refetch)
  const updatePreferences = useCallback((newPreferences: UserPreferences) => {
    setUserData(prevData => ({
      ...prevData,
      preferences: newPreferences
    }));

    // También actualizar el cache si existe
    const updateCache = async () => {
      const { data: claims } = await supabase.auth.getClaims();
      if (claims?.claims?.sub) {
        const userId = claims.claims.sub;
        const cached = userDataCache.get(userId);
        if (cached) {
          const updatedCacheData = {
            ...cached.data,
            preferences: newPreferences
          };
          userDataCache.set(userId, {
            data: updatedCacheData,
            timestamp: cached.timestamp
          });
        }
      }
    };
    updateCache();
  }, [supabase]);

  // Función específica para actualizar username (más común)
  const setUsername = useCallback((username: string) => {
    updateProfile({ username });
  }, [updateProfile]);


  useEffect(() => {
    const initializeUserData = async () => {
      try {
        // Verificar si ya tenemos data válida en cache antes de hacer fetch
        const { data: claims, error: claimsError } = await supabase.auth.getClaims();
        if (isInvalidRefreshTokenError(claimsError)) {
          await clearStaleLocalSession();
          setLoading(false);
          setIsInitialized(true);
          return;
        }
        if (claims?.claims?.sub) {
          const userId = claims.claims.sub;
          const now = Date.now();
          const cached = userDataCache.get(userId);
          
          // Si tenemos cache válido, usarlo directamente sin loading pero con email fresco
          if (cached && (now - cached.timestamp) < CACHE_TTL) {
            // Get fresh email from auth even when using cache
            const { data: { user } } = await supabase.auth.getUser();
            const emailFromAuth = user?.email || '';
            
            const updatedUserData = {
              ...cached.data,
              profile: cached.data.profile ? {
                ...cached.data.profile,
                email: emailFromAuth
              } : null
            };
            
            setUserData(updatedUserData);
            setLoading(false);
            setIsInitialized(true);
            return; // No hacer fetch si el cache es válido
          }
        }
        
        // Solo hacer fetch si no hay cache válido
        await fetchUserData();
        setIsInitialized(true);
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          await clearStaleLocalSession();
        }
        setLoading(false);
        setIsInitialized(true);
      }
    };

    initializeUserData();

    // Escuchar cambios de autenticación
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        // Solo responder a eventos de auth después de la inicialización
        if (!isInitialized) return;

        if (event === 'SIGNED_IN') {
          // Solo refrescar si realmente hay un cambio de usuario o es un nuevo login
          const currentUserId = userData.profile?.id;
          const newUserId = session?.user?.id;
          
          // Si no hay usuario actual o el usuario cambió, hacer refresh
          if (!currentUserId || currentUserId !== newUserId) {
            fetchUserData(true); // Forzar refresh para nuevo usuario
          }
        } else if (event === 'TOKEN_REFRESHED') {
          // Solo actualizar si hay cambios significativos en la sesión
          // En la mayoría de casos, el token refresh no requiere refetch completo
          const currentUserId = userData.profile?.id;
          const sessionUserId = session?.user?.id;
          
          if (currentUserId !== sessionUserId) {
            fetchUserData(false);
          }
        } else if (event === 'SIGNED_OUT') {
          setError(null); // Clear error immediately on logout
          setUserData({ profile: null, preferences: null });
          setLoading(true);
          setIsInitialized(false);
          userDataCache.clear();
        }
      }
    );

    // Sync active session across browser tabs: if another tab signed in as a different user
    // (updating shared Supabase cookies), refresh UserContext immediately when this tab regains focus.
    const syncSessionOnFocus = async () => {
      if (document.visibilityState === 'hidden') return;
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (isInvalidRefreshTokenError(sessionError)) {
        await clearStaleLocalSession();
        if (userData.profile?.id) {
          window.location.assign('/auth/login');
        }
        return;
      }
      const sessionUserId = session?.user?.id ?? null;
      const currentProfileId = userData.profile?.id ?? null;
      if (!sessionUserId && currentProfileId) {
        userDataCache.clear();
        setUserData({ profile: null, preferences: null });
        window.location.assign('/auth/login');
      } else if (sessionUserId && sessionUserId !== currentProfileId) {
        userDataCache.delete(sessionUserId);
        await fetchUserData(true);
      }
    };

    window.addEventListener('focus', syncSessionOnFocus);
    document.addEventListener('visibilitychange', syncSessionOnFocus);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('focus', syncSessionOnFocus);
      document.removeEventListener('visibilitychange', syncSessionOnFocus);
    };
  }, [supabase, isInitialized, userData.profile?.id, fetchUserData, clearStaleLocalSession]);


  const value: UserContextType = {
    userData,
    loading,
    error,
    updateProfile,
    updatePreferences,
    setUsername,
  };

  return (
    <UserContext.Provider value={value}>
      {children}
    </UserContext.Provider>
  );
};