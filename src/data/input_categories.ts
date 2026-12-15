export interface InputCategory {
  key: string;
  label: string;
  emoji: string;
  description?: string;
  regulator?: 'NAFDAC' | 'NASC' | null;
  requires_license: boolean;
  authority_note?: string;
}

export const INPUT_CATEGORIES: InputCategory[] = [
  {
    key: 'seeds',
    label: 'Seeds',
    emoji: '🌱',
    description: 'Certified seed varieties for crops',
    regulator: 'NASC',
    requires_license: true,
    authority_note: 'National Agricultural Seeds Council (NASC) certification required',
  },
  {
    key: 'pesticides',
    label: 'Pesticides',
    emoji: '🧪',
    description: 'Insecticides, fungicides, rodenticides',
    regulator: 'NAFDAC',
    requires_license: true,
    authority_note: 'NAFDAC Pesticide Registration mandatory',
  },
  {
    key: 'herbicides',
    label: 'Herbicides',
    emoji: '🌿',
    description: 'Weed control chemicals',
    regulator: 'NAFDAC',
    requires_license: true,
    authority_note: 'NAFDAC Pesticide Registration mandatory',
  },
  {
    key: 'fertilizer',
    label: 'Fertilizer',
    emoji: '💧',
    description: 'NPK, urea, organic fertilizer',
    regulator: null,
    requires_license: false,
    authority_note: 'State agricultural merchant license recommended',
  },
  {
    key: 'organic_fertilizer',
    label: 'Organic Fertilizer',
    emoji: '♻️',
    description: 'Compost, manure, bio-fertilizers',
    regulator: null,
    requires_license: false,
  },
  {
    key: 'vet_drugs',
    label: 'Vet Drugs',
    emoji: '💊',
    description: 'Vaccines, antibiotics, dewormers',
    regulator: 'NAFDAC',
    requires_license: true,
    authority_note: 'NAFDAC Veterinary Medicines Registration required',
  },
  {
    key: 'feed',
    label: 'Animal Feed',
    emoji: '🌾',
    description: 'Poultry, cattle, fish feed',
    regulator: 'NAFDAC',
    requires_license: true,
    authority_note: 'NAFDAC registered feed required',
  },
  {
    key: 'farm_equipment',
    label: 'Farm Equipment',
    emoji: '🚜',
    description: 'Tractors, planters, harvesters',
    regulator: null,
    requires_license: false,
  },
  {
    key: 'irrigation',
    label: 'Irrigation',
    emoji: '💦',
    description: 'Pumps, drip systems, sprinklers',
    regulator: null,
    requires_license: false,
  },
  {
    key: 'tools',
    label: 'Hand Tools',
    emoji: '🔧',
    description: 'Hoes, cutlasses, sprayers',
    regulator: null,
    requires_license: false,
  },
];

export function getRequiredLicenses(categories: string[]): {
  nafdac: boolean;
  nasc: boolean;
} {
  return {
    nafdac: categories.some(c => ['pesticides','herbicides','vet_drugs','feed'].includes(c)),
    nasc: categories.includes('seeds'),
  };
}
