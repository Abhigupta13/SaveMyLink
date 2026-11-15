import ExpensesClient from './ExpensesClient';
import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';

/** Server shell so page props (async params/searchParams) are not passed into the client tree. */
export default async function ExpensesPage() {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('expenses')) return <FeatureOff feature="expenses" />;
  return <ExpensesClient />;
}
