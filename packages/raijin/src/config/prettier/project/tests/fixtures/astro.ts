export const embeddedSource = `import { zeta, a } from './z'
import { longerName } from './a'
import { join } from 'node:path'

import './reset'
import { component } from './component'
import './theme'

export { foo } from './f'
export { longerName } from './g'

type Short = 'a' | 'b' | 'c' | 'd' | 'e'
type Long = 'a' | 'b' | 'c' | 'd' | 'e' | 'f'
type Keys = Pick<User, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>
`
