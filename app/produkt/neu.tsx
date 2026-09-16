import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { ProductForm } from '@/components/spaeti/ProductForm';
import { goBackOrReplace } from '@/lib/navigation';
import { useInventoryStore } from '@/lib/store';

export default function NeuesProduktScreen() {
  const { barcode } = useLocalSearchParams<{ barcode?: string }>();
  const addProduct = useInventoryStore((state) => state.addProduct);

  return (
    <View className="bg-background flex-1">
      <ProductForm
        defaultBarcode={barcode}
        submitLabel="Produkt anlegen"
        onCancel={() => goBackOrReplace('/')}
        onSubmit={(draft) => {
          addProduct(draft);
          goBackOrReplace('/');
        }}
      />
    </View>
  );
}
