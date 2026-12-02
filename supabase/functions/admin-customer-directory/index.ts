const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
})

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const baseUrl = Deno.env.get('SUPABASE_URL') || ''
  const serviceKey = Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const publicKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || ''
  if (!baseUrl || !serviceKey || !publicKey) return json({ error: 'Customer directory service is not configured.' }, 503)

  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer\\s+\\S+/i.test(authorization)) return json({ error: 'Administrator sign-in is required.' }, 401)

  const authResponse = await fetch(`${baseUrl}/auth/v1/user`, {
    headers: { apikey: publicKey, Authorization: authorization },
  })
  if (!authResponse.ok) return json({ error: 'Your session could not be verified.' }, 401)
  const authUser = await authResponse.json()
  if (!authUser?.id) return json({ error: 'Administrator sign-in is required.' }, 401)

  const serviceHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  const rest = async (path: string) => {
    const response = await fetch(`${baseUrl}/rest/v1/${path}`, { headers: serviceHeaders })
    const body = await response.text()
    let payload: any = null
    try { payload = body ? JSON.parse(body) : null } catch { payload = body }
    if (!response.ok) throw new Error(`Directory query failed (${response.status}).`)
    return payload
  }

  try {
    const adminProfiles = await rest(`profiles?id=eq.${encodeURIComponent(authUser.id)}&select=role&limit=1`) as Array<{ role?: string }>
    if (String(adminProfiles?.[0]?.role || '').toLowerCase() !== 'admin') {
      return json({ error: 'You are not permitted to view customer accounts.' }, 403)
    }

    const [profiles, orderRows] = await Promise.all([
      rest('profiles?select=id,role,display_name') as Promise<Array<{ id: string; role?: string; display_name?: string | null }>>,
      rest('orders?select=user_id,customer_id,profile_id&limit=10000') as Promise<Array<{ user_id?: string | null; customer_id?: string | null; profile_id?: string | null }>>,
    ])
    const profileById = new Map((profiles || []).map((profile) => [String(profile.id), profile]))
    const orderCounts = new Map<string, number>()
    for (const order of orderRows || []) {
      const id = String(order.user_id || order.customer_id || order.profile_id || '')
      if (id) orderCounts.set(id, (orderCounts.get(id) || 0) + 1)
    }

    const users: Array<Record<string, any>> = []
    for (let page = 1; page <= 10; page += 1) {
      const response = await fetch(`${baseUrl}/auth/v1/admin/users?page=${page}&per_page=100`, { headers: serviceHeaders })
      if (!response.ok) throw new Error('The Auth user directory could not be read.')
      const payload = await response.json()
      const batch = Array.isArray(payload?.users) ? payload.users : []
      users.push(...batch)
      if (batch.length < 100) break
    }

    const customers = users
      .filter((account) => String(profileById.get(String(account.id))?.role || '').toLowerCase() !== 'admin')
      .map((account) => {
        const profile = profileById.get(String(account.id))
        const metadata = account.user_metadata || {}
        const displayName = String(profile?.display_name || metadata.full_name || metadata.name || metadata.display_name || '').trim()
        return {
          id: account.id,
          display_name: displayName || null,
          email: account.email || null,
          created_at: account.created_at || null,
          last_sign_in_at: account.last_sign_in_at || null,
          order_count: orderCounts.get(String(account.id)) || 0,
        }
      })
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))

    return json({ customers, returned: customers.length, truncated: users.length >= 1000 })
  } catch (failure) {
    return json({ error: failure instanceof Error ? failure.message : 'The customer directory could not be loaded.' }, 500)
  }
})
