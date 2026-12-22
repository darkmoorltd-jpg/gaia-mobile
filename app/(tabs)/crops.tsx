import QuickScanScreen from '../../src/screens/QuickScanScreen';
import FeatureGate from '../../src/components/FeatureGate';

export default function CropsTab() {
  return (
    <FeatureGate flag="crops">
      <QuickScanScreen />
    </FeatureGate>
  );
}
