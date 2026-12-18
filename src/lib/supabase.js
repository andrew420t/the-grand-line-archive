import { createClient } from '@supabase/supabase-js'
import { resolveSupabaseConfig, isSupabaseConfigAllowed } from './supabaseConfig.js'

const runtimeEnv = import.meta.env || {}
export const isPreviewBuild = runtimeEnv.VITE_PREVIEW_BUILD === true
const { url: configuredSupabaseUrl, key: configuredSupabaseKey } = resolveSupabaseConfig(runtimeEnv, isPreviewBuild)
const previewConfigAllowed = isSupabaseConfigAllowed(configuredSupabaseUrl, isPreviewBuild)

// A preview with a missing or incorrect Testing URL must run without Supabase.
// Never allow a branch-preview bundle to connect to a Production or unknown project.
const supabaseUrl = previewConfigAllowed ? configuredSupabaseUrl : ''
const supabaseKey = previewConfigAllowed ? configuredSupabaseKey : ''

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseKey)

export const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null
