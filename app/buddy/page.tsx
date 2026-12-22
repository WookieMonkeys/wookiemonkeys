import type { Metadata } from 'next'
import BuddyGame from '@/components/BuddyGame'

export const metadata: Metadata = {
  title: 'Buddy | Wookie Monkeys',
  description: 'A physics toy. Grab the buddy, throw things at it, and unlock more tools.',
}

export default function BuddyPage() {
  return <BuddyGame />
}
