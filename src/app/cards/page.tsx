import CardsClient from './CardsClient';
import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';
import '@/styles/cards.css';

export default async function CardsPage() {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('cards')) return <FeatureOff feature="cards" />;
  return <CardsClient />;
}
