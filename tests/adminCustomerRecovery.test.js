import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync(new URL('../supabase/migrations/20261202040000_admin_customer_recovery_inbox.sql', import.meta.url), 'utf8')
const dashboard = readFileSync(new URL('../src/admin/AdminDashboard.jsx', import.meta.url), 'utf8')
const directoryFunction = readFileSync(new URL('../supabase/functions/admin-customer-directory/index.ts', import.meta.url), 'utf8')

test('account recovery inbox migration is additive and protects customer requests with admin RLS', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.account_recovery_requests/)
  assert.match(migration, /ALTER TABLE public\.account_recovery_requests ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /FOR SELECT TO authenticated\s+USING \(public\.is_admin\(\)\)/)
  assert.match(migration, /FOR UPDATE TO authenticated[\s\S]*WITH CHECK \(public\.is_admin\(\)\)/)
  assert.match(migration, /DROP POLICY IF EXISTS/)
  assert.doesNotMatch(migration, /DROP TABLE|DROP COLUMN|TRUNCATE TABLE/i)
})

test('forgot-email submission remains generic and rate limited', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.submit_account_email_recovery/)
  assert.match(migration, /SECURITY DEFINER/)
  assert.match(migration, /created_at > now\(\) - interval '24 hours'/)
  assert.match(migration, /IF v_recent >= 3 THEN/)
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.submit_account_email_recovery/)
})

test('admin dashboard exposes a recovery inbox and customer email / last login fields', () => {
  assert.match(dashboard, /id: 'account-recovery', label: 'Account Recovery'/)
  assert.match(dashboard, /function AccountRecoveryInbox\(/)
  assert.match(dashboard, /contact_email/)
  assert.match(dashboard, /Last login:/)
  assert.match(dashboard, /admin-customer-directory/)
  assert.match(dashboard, /Passwords and password hashes are never returned or displayed/)
})

test('customer directory Edge Function verifies administrator role and returns only safe account fields', () => {
  assert.match(directoryFunction, /auth\/v1\/user/)
  assert.match(directoryFunction, /profiles\?id=eq\./)
  assert.match(directoryFunction, /role\s*\|\| ''\)\.toLowerCase\(\) !== 'admin'/)
  assert.match(directoryFunction, /display_name:/)
  assert.match(directoryFunction, /email:/)
  assert.match(directoryFunction, /last_sign_in_at:/)
  assert.doesNotMatch(directoryFunction, /password_hash|encrypted_password|user_password/i)
})
