import { Badge } from '../../components/ui/Badge';
import { SALE_STATUS_LABEL, type SaleStatusKey } from '../../utils/labels';

const TONE: Record<SaleStatusKey, 'positive' | 'muted' | 'negative'> = {
  paid: 'positive',
  partial: 'muted',
  credit: 'negative',
  void: 'muted',
};

/** Status label of a sale: Lunas, Sebagian, Kasbon or Batal. */
export function SaleStatusBadge({ status }: { status: SaleStatusKey }) {
  return <Badge text={SALE_STATUS_LABEL[status]} tone={TONE[status]} />;
}
