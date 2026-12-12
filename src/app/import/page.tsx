import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';
import ImportPageClient from './ImportPageClient';

export default async function ImportPage() {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('import')) return <FeatureOff feature="import" />;
  return <ImportPageClient />;
}