/**
 * Product capability contract for GAIA Video Agronomist.
 *
 * This catalog describes intended visual capabilities separately from live
 * inference availability. A capability is never advertised as operational
 * until a dedicated, verified adapter and backend contract are registered.
 */
export type VideoCapabilityStatus = 'active' | 'planned' | 'sensor_or_lab_required';

export interface VideoDetectionCapability {
  id: string;
  specialist: string;
  title: string;
  status: VideoCapabilityStatus;
  detects: string[];
  cannotConclude: string[];
}

export const VIDEO_DETECTION_CAPABILITIES: readonly VideoDetectionCapability[] = [
  {
    id: 'crop',
    specialist: 'CropID',
    title: 'Crop identity and visible structure',
    status: 'active',
    detects: ['Crop species candidates and supported canonical crop identity', 'Visible plant organs and crop structures', 'Mixed or unclear crop scenes requiring field confirmation'],
    cannotConclude: ['Variety or cultivar when not visually distinguishable', 'Plant population or yield from uncalibrated frames'],
  },
  {
    id: 'disease',
    specialist: 'DiseaseID',
    title: 'Crop disease and symptom investigation',
    status: 'planned',
    detects: ['Visible lesions, spots, blights, rusts, mildews, mosaics and rots', 'Affected plant organ and symptom distribution within the frame', 'Host-compatible disease candidates and differential explanations'],
    cannotConclude: ['Pathogen confirmation from appearance alone', 'Disease absence from one clean frame', 'Field-wide incidence or severity from sparse sampling'],
  },
  {
    id: 'pest',
    specialist: 'PestID',
    title: 'Insect pests and feeding damage',
    status: 'planned',
    detects: ['Visible insects, larvae, eggs and mites when image resolution permits', 'Chewing, sucking, mining, boring and scraping damage patterns', 'Affected crop organ and visible pest evidence'],
    cannotConclude: ['Hidden pests not visible in the frame', 'Economic threshold or population density without calibrated sampling'],
  },
  {
    id: 'weed',
    specialist: 'WeedID',
    title: 'Weed identity and crop competition',
    status: 'active',
    detects: ['Crop-conditioned weed species candidates', 'Broadleaf, grass, sedge and parasitic weed forms', 'Visible weed presence in the sampled frame'],
    cannotConclude: ['Farm-wide weed cover or infestation from a few frames', 'Herbicide prescription without crop, stage, label and local regulatory checks'],
  },
  {
    id: 'plant_health',
    specialist: 'PlantHealthID',
    title: 'Plant stress and visible health indicators',
    status: 'planned',
    detects: ['Wilting, chlorosis, necrosis, scorching, stunting and lodging', 'Canopy gaps, leaf deformation and visible water-stress indicators', 'Symptom patterns that may warrant disease, pest or nutrient investigation'],
    cannotConclude: ['Definitive nutrient deficiency from leaf colour alone', 'Root health, plant water potential or internal physiology from RGB video'],
  },
  {
    id: 'soil_surface',
    specialist: 'SoilSurfaceID',
    title: 'Visible soil-surface condition',
    status: 'planned',
    detects: ['Surface crusting, erosion, rills, exposed roots and sediment', 'Waterlogging, standing water, cracks, residue and mulch cover', 'Visible compaction indicators that require field confirmation'],
    cannotConclude: ['Soil pH, NPK, salinity, organic carbon or moisture content', 'Heavy metals, hydrocarbons, pathogens or other contaminants'],
  },
  {
    id: 'farm_structure',
    specialist: 'FarmStructureID',
    title: 'Crop stand and field structure',
    status: 'planned',
    detects: ['Plant spacing, row arrangement and visible missing stands', 'Canopy closure, lodging, broken stems and irrigation or drainage features', 'Potential plant counts in calibrated, bounded sampling plots'],
    cannotConclude: ['Reliable plants-per-hectare from arbitrary camera footage', 'Whole-farm uniformity without representative georeferenced sampling'],
  },
  {
    id: 'harvest',
    specialist: 'HarvestID',
    title: 'Maturity, produce quality and harvest evidence',
    status: 'planned',
    detects: ['Visible fruit, pod, ear and grain maturity indicators', 'Rot, cracking, bruising, pest damage and surface defects', 'Countable yield components in calibrated sample frames'],
    cannotConclude: ['Final yield or weight without calibration and harvest records', 'Internal quality, moisture or food safety from RGB appearance'],
  },
  {
    id: 'animal',
    specialist: 'AnimalID',
    title: 'Livestock visual assessment',
    status: 'planned',
    detects: ['Animal species and breed candidates where distinguishable', 'Visible wounds, skin changes, external parasites and posture', 'Lameness indicators, body-condition cues and visible herd counts'],
    cannotConclude: ['Definitive internal disease diagnosis or pregnancy', 'Temperature, blood parameters or hidden organ pathology'],
  },
  {
    id: 'aquaculture',
    specialist: 'AquacultureID',
    title: 'Fish and pond visual assessment',
    status: 'planned',
    detects: ['Fish species candidates and visible stock counts in suitable footage', 'External lesions, fin damage, abnormal swimming and surface gasping', 'Pond surface condition, dead fish and feeding activity'],
    cannotConclude: ['Dissolved oxygen, pH, ammonia, nitrite or water chemistry', 'Internal fish disease or reliable biomass without calibration'],
  },
] as const;

export const VIDEO_DETECTION_PRINCIPLES = [
  'Detect visible evidence first; diagnose causes only with host, symptom, context and authoritative knowledge checks.',
  'Keep detection, diagnosis, severity, prevalence and confidence as separate outputs.',
  'Every finding must link to the exact frame, timestamp, capture quality and available location.',
  'A non-detection means not seen in the sampled evidence, not absent from the farm.',
  'Escalate ambiguous, high-impact or low-confidence findings for another view, field inspection or laboratory test.',
] as const;
