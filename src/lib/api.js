export async function api(endpoint, options = {}) {
  const { body, ...rest } = options
  const response = await fetch(`/api/${endpoint}`, {
    ...rest,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'The local request failed.')
  return result
}
