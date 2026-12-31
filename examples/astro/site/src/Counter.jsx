import { useState } from 'react'
import { title } from '@example/shared'

export default function Counter() {
  const [count, setCount] = useState(0)
  return (
    <button type='button' onClick={() => setCount(count + 1)}>
      {title}: {count}
    </button>
  )
}
