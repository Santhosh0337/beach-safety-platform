import {riskLabels} from '../../shared/riskLabels';
export type DevStatus = 'PROTOTYPE' | 'PLANNED';

export const SECTION_IDS = ['platform', 'roles', 'risk', 'status'] as const;

export const NAV_LINKS: ReadonlyArray<{ id: (typeof SECTION_IDS)[number]; label: string }> = [
  { id: 'platform', label: 'Platform' },
  { id: 'roles', label: 'Roles' },
  { id: 'risk', label: 'Risk model' },
  { id: 'status', label: 'Status' },
];

export const FEATURES: ReadonlyArray<{
  index: string;
  title: string;
  body: string;
  status: DevStatus;
}> = [
  {
    index: '01',
    title: 'Beach risk map',
    body: 'A beach-wide modelled forecast indicator with reasons, sources and timestamps. Simulated example zones are labelled separately. Verified local safety zones are not yet available.',
    status: 'PROTOTYPE',
  },
  {
    index: '02',
    title: 'Advisories and hazards',
    body: 'Manual, source-linked notices where available. Recorded closures and critical hazards take precedence.',
    status: 'PROTOTYPE',
  },
  {
    index: '03',
    title: 'Reports and incidents',
    body: 'Signed-in visitors can submit hazard reports. Assigned authority accounts can view reports for their regions. Incident exercises are private simulations.',
    status: 'PROTOTYPE',
  },
  {
    index: '04',
    title: 'Role-based access',
    body: 'Accounts start as tourists. An administrator assigns other roles and authority regions; fisherman and lifeguard accounts have separate exercise tools.',
    status: 'PROTOTYPE',
  },
];

export type RoleInfo = {
  id: string;
  label: string;
  title: string;
  summary: string;
  items: readonly string[];
  note?: string;
  status: DevStatus;
};

export const ROLES: readonly RoleInfo[] = [
  {
    id: 'tourist',
    label: 'Tourist',
    title: 'Know the risk before you go.',
    summary:
      'Check modelled conditions, explore the map and follow your requests.',
    items: [
      'Explore forecast indicators and clearly labelled example zones',
      'Read available notices and check their sources',
      'Report hazards and follow their status',
      'Practise a missing-person or SOS scenario',
    ],
    note: 'In this prototype, SOS is not connected to any emergency service.',
    status: 'PROTOTYPE',
  },
  {
    id: 'fisherman',
    label: 'Fisherman',
    title: 'Plan the trip, then check back in.',
    summary:
      'Review wind and restrictions, then practise checking in after a trip.',
    items: [
      'Review posted restrictions and unknown conditions',
      'Register a trip with departure and expected-return times',
      'Share location updates only with your consent',
      'Confirm a safe return; overdue trips are flagged for follow-up',
    ],
    note: 'Fishing suitability is unassessed. Trip monitoring is simulated.',
    status: 'PROTOTYPE',
  },
  {
    id: 'lifeguard',
    label: 'Lifeguard',
    title: 'See what needs attention first.',
    summary: 'Track assigned simulations, record observations and review case history.',
    items: [
      'Acknowledge assignments and update status: en route, on scene, resolved',
      'Record observations for assigned exercises',
      'Review relevant zone conditions for an incident',
      'Escalate to the coastal authority when needed',
    ],
    status: 'PROTOTYPE',
  },
  {
    id: 'authority',
    label: 'Authority',
    title: 'One view of the coastline.',
    summary:
      'Manage incidents, view registry analytics and review Gemini suggestions.',
    items: [
      'Overview of zones, advisories, reports and incidents',
      'Create and manage advisories and restrictions',
      'Review and verify reports; assign lifeguards to incidents',
      'Track record histories and regional access',
    ],
    status: 'PROTOTYPE',
  },
];

export type RiskState = {
  id: string;
  label: string;
  tag: string;
  color: string;
  meaning: string;
};

export const RISK_STATES: readonly RiskState[] = [
  {
    id: 'green',
    label: 'Green',
    tag: riskLabels.green.toUpperCase(),
    color: '#55A630',
    meaning:
      'Lower assessed risk under the configured rules. It is never a guarantee that the water is safe.',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    tag: riskLabels.yellow.toUpperCase(),
    color: '#F9C74F',
    meaning: 'Caution is warranted. Conditions may change quickly, so check the reasons shown.',
  },
  {
    id: 'orange',
    label: 'Orange',
    tag: riskLabels.orange.toUpperCase(),
    color: '#F9844A',
    meaning: 'Elevated risk. Avoid entering the water unless official guidance says otherwise.',
  },
  {
    id: 'red',
    label: 'Red',
    tag: riskLabels.red.toUpperCase(),
    color: '#E63946',
    meaning:
      'High risk, or an applicable critical official warning. A low score can never override a valid warning.',
  },
  {
    id: 'gray',
    label: 'Gray',
    tag: riskLabels.gray.toUpperCase(),
    color: '#8B9098',
    meaning:
      'Unknown, stale or insufficient data. Missing information is never shown as safe, and never as dangerous either.',
  },
];

export const PRINCIPLES: ReadonlyArray<{ index: string; title: string; body: string }> = [
  {
    index: 'A',
    title: 'Recorded closures come first',
    body: 'Warnings from authorities are shown separately from calculated scores and are never overridden by them.',
  },
  {
    index: 'B',
    title: 'Every value shows its source',
    body: 'Each reading carries its provider, timestamp and age, so stale or modelled data is easy to spot.',
  },
  {
    index: 'C',
    title: 'Demonstration data is labelled',
    body: 'Anything simulated is clearly marked and kept apart from real-world conditions.',
  },
];
