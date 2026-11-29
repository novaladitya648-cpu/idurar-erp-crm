import { useParams } from 'react-router-dom';
import QuoteEditor from '@/modules/QuoteModule/QuoteEditor';

export default function QuoteUpdate() {
  const { id } = useParams();
  return <QuoteEditor id={id} />;
}
