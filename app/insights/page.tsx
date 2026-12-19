import type { Metadata } from 'next';
import InsightsView from './view';

export const metadata: Metadata = { title: 'Insights' };

export default function Page() {
  return <InsightsView />;
}
