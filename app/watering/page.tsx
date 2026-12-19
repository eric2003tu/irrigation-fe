import type { Metadata } from 'next';
import WateringView from './view';

export const metadata: Metadata = { title: 'Watering' };

export default function Page() {
  return <WateringView />;
}
