import type { Doc } from 'prettier'

import { doc }      from 'prettier'

const isUnionGroup = (contents: Doc, size: number): boolean => {
  if (!Array.isArray(contents) || contents.length !== size) return false
  const [first] = contents
  if (!Array.isArray(first)) return false
  const [prefix] = first
  return (
    typeof prefix === 'object' &&
    !Array.isArray(prefix) &&
    prefix.type === 'if-break' &&
    prefix.breakContents === '| '
  )
}

export const printUnion = (printed: Doc, size: number): Doc =>
  doc.utils.mapDoc(printed, (part) => {
    if (typeof part === 'string') return part
    if (Array.isArray(part)) {
      if (
        part.length !== size * 2 - 1 ||
        !part.every((item, index) => index % 2 === 0 || item === ' | ')
      ) {
        return part
      }
      const { hardline, indent, join } = doc.builders
      const members = part.filter((_, index) => index % 2 === 0)
      return indent([hardline, '| ', join([hardline, '| '], members)])
    }
    if (part.type === 'group' && isUnionGroup(part.contents, size)) {
      return { ...part, break: true }
    }
    return part
  })
