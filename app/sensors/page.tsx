import type { Metadata } from 'next';
import SensorsView from './view';

export const metadata: Metadata = { title: 'Sensors' };

export default function Page() {
  return <SensorsView />;
}
