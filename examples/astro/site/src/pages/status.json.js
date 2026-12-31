import { title } from '@example/shared'

export const GET = ({ url }) => Response.json({ title, id: url.searchParams.get('id') })
