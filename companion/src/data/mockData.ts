export type SyncState = 'System Active' | 'Syncing' | 'Attention';

export interface DashboardActionCard {
  id: string;
  tone: 'warning' | 'success';
  eyebrow: string;
  title: string;
  description: string;
  cta: string;
  href: string;
}

export interface RecentItem {
  id: string;
  type: 'report' | 'recording' | 'scan';
  title: string;
  meta: string;
  status: string;
  tone: 'warning' | 'success' | 'neutral';
  href: string;
}

export interface IdScanRecord {
  id: string;
  personName: string;
  subtitle: string;
  alert: boolean;
  status: string;
  summary: {
    dateOfBirth: string;
    nationality: string;
    sex: string;
    personalNumber: string;
  };
  priorRecords: string[];
  extractedProfile: {
    fullName: string;
    personalNumber: string;
    surname: string;
    givenNames: string;
    dateOfBirth: string;
    nationality: string;
    sex: string;
    dateIssued: string;
    dateExpiry: string;
    issuer: string;
    idReferenceNumber: string;
    categories: string;
  };
}

export interface RecordingRecord {
  id: string;
  title: string;
  date: string;
  location: string;
  tags: string[];
  tone: 'warning' | 'primary' | 'success';
  href: string;
  detailTitle: string;
  approvalText?: string;
  videoLabel: string;
  audioLabel: string;
  transcriptLabel: string;
  summary: string;
  transcript: string[];
  videoSrc?: string;
  audioSrc?: string;
}

export interface ReportRecord {
  id: string;
  title: string;
  incidentId: string;
  date: string;
  location: string;
  status: 'Action Needed' | 'Submitted';
  approvedLabel?: string;
  href: string;
  summaryTitle: string;
  summaryBody: string;
  transcript: string[];
}

const lines = (...entries: string[]) => entries;

export const officerName = 'P1 Svensson';
export const officerBadgeName = 'Officer Andersson';
export const syncState: SyncState = 'System Active';
export const badgeBattery = '78%';
// Use BASE_URL so assets resolve correctly when served under /police-companion/
export const demoVideoSrc = `${import.meta.env.BASE_URL}media/soder-hornstull-pursuit.mp4`;
export const demoAudioSrc = `${import.meta.env.BASE_URL}media/dispatch-1.mp3`;
export const trafficStopHornsgatanVideoSrc = `${import.meta.env.BASE_URL}media/soder-hornstull-pursuit.mp4`;
export const trafficStopMariatorgetVideoSrc = `${import.meta.env.BASE_URL}media/soder-moped-pursuit.mp4`;
export const trafficStopRingvagenVideoSrc = `${import.meta.env.BASE_URL}media/soder-ringvagen-dui.mp4`;
export const trafficStopSkanstullVideoSrc = `${import.meta.env.BASE_URL}media/soder-skanstull-stop.mp4`;
export const trafficStopRadio1Src = `${import.meta.env.BASE_URL}media/dispatch-1.mp3`;
export const trafficStopRadio2Src = `${import.meta.env.BASE_URL}media/dispatch-2.mp3`;
export const soderRadioTrafficStopSrc = `${import.meta.env.BASE_URL}media/dispatch-3.mp3`;
export const soderRadioNoiseSrc = `${import.meta.env.BASE_URL}media/dispatch-4.mp3`;
export const soderRadioRetailSrc = `${import.meta.env.BASE_URL}media/dispatch-5.mp3`;
export const soderRadioDomesticSrc = `${import.meta.env.BASE_URL}media/dispatch-2.mp3`;

const trafficStopSoderTranscript = lines(
  'Dispatch: Unit 12, suspicious vehicle leaving Hornstulls strand toward Långholmsgatan, partial plate Charlie-Xray-41.',
  'Officer: Unit 12 visual, blue Volvo wagon now eastbound past Hornstull, initiating stop by Bergsunds strand.',
  'Officer: Driver is complying and rolling to a safe position, hazard lights on.',
  'Officer: Contact made. One male driver, one passenger, both speaking English, documents requested.',
  'Driver: We came off Västerbron and missed the turn, sorry about the lane drift.',
  'Officer: Driver licence received, registration in order, passenger states they are heading to Mariatorget.',
  'Dispatch: Plate returns registered owner in Solna, no stolen hit, prior warning for unsafe lane change last month.',
  'Officer: Copy. I smell fresh paint thinner from cargo area, asking driver to open rear compartment.',
  'Passenger: It is renovation gear for a flat on Brännkyrkagatan.',
  'Officer: Cargo check shows paint cans, rollers, and sealed tools. No contraband observed.',
  'Officer: Driver administered roadside sobriety check, result negative.',
  'Officer: Advising driver on lane discipline around Hornstull merge and documenting field interview.',
  'Dispatch: Logged as suspicious vehicle stop, no further units needed.',
  'Officer: Stop concluded without detention. Vehicle released toward Hornsgatan.'
);

const noiseComplaintTranscript = lines(
  'Dispatch: Unit 21, repeated noise complaints from Åsögatan 14, callers report loud music and balcony shouting.',
  'Officer: Unit 21 arriving courtyard side, can hear bass from street level.',
  'Officer: Building entry gained by complainant on second floor, making contact with reported flat.',
  'Resident: Sorry, we did not realise the balcony doors were open.',
  'Officer: Explaining local quiet hours and advising that neighbours have called twice within twenty minutes.',
  'Second resident: We are shutting the speaker down now and guests are leaving.',
  'Officer: Music volume reduced immediately, confirming inside occupancy is around six persons.',
  'Dispatch: Copy, keep us updated if landlord contact is needed.',
  'Officer: Neighbour from flat 3B confirms the noise has dropped to normal conversation level.',
  'Officer: No signs of assault, damage, or intoxicated persons needing care.',
  'Officer: Party host warned that a renewed disturbance will lead to formal enforcement action.',
  'Dispatch: Complaint logged as resolved at scene.',
  'Officer: Unit 21 clear from Åsögatan, returning to patrol toward Medborgarplatsen.'
);

const shopliftingTranscript = lines(
  'Dispatch: Caller reports a scooter with folded plate holder parked oddly by the Timmermansgatan garage access near Mariatorget.',
  'Officer: Unit 14 on scene, dark scooter backed against barrier wall, no rider present.',
  'Officer: Ignition barrel scratched, front fairing loose, and rear plate bent upward to hide the registration.',
  'Dispatch: Running visible VIN fragment and partial plate from frame sticker.',
  'Officer: Photographing handlebar damage, lock area, and left-side scrape marks.',
  'Witness: Two young males left it here twenty minutes ago and walked toward Swedenborgsgatan.',
  'Dispatch: VIN match likely to overnight stolen scooter from Johanneshov, owner informed and crime report linked.',
  'Officer: Checking storage compartment, finding gloves, fuel receipt, and broken phone mount.',
  'Officer: CCTV requested from garage entrance and café frontage covering Timmermansgatan corner.',
  'Dispatch: No suspect hit yet, but patrol in sector advised to watch for two males on foot from the drop-off.',
  'Officer: Recovery truck requested, scene log updated, evidence bag prepared for loose items.',
  'Officer: Vehicle seized for forensic handling, no further confrontation at scene.',
  'Dispatch: Case number assigned, follow-up investigator to review cameras and witness details.'
);

const assaultTranscript = lines(
  'Dispatch: Unit 33, rider on dark scooter just refused a stop on Götgatan near Medborgarplatsen, heading north toward Slussen.',
  'Officer: Unit 33 visual, scooter cutting between buses by Högbergsgatan, helmeted rider wearing black jacket and grey backpack.',
  'Officer: Speed moderate but evasive, rider using cycle lane edge and ignoring blue-light stop signal.',
  'Dispatch: Additional unit moving to Katarinavägen ramp to contain at Slussen connector.',
  'Officer: Scooter now descending toward Stadsgårdsleden service road, one near miss with delivery van, continuing pursuit with caution.',
  'Witness: Rider jumped the red at Södermalmstorg and nearly clipped a pedestrian crossing toward the bus terminal.',
  'Officer: Copy. Maintaining distance, bodycam capturing route and plate holder appears folded upward.',
  'Dispatch: CCTV pull requested from Slussen transit cameras and fuel station at Folkungagatan approach.',
  'Officer: Rider abandoned scooter by concrete barrier under Katarinavägen and ran toward the stairs to Mosebacke.',
  'Officer: Scooter secured. No keys in ignition, VIN check pending, backpack left on saddle rail.',
  'Dispatch: Vehicle check shows suspected stolen moped reported from Johanneshov overnight.',
  'Officer: Scene documented, witness numbers collected, pursuit report drafted with recovered vehicle evidence.',
  'Dispatch: Search continuing on foot around Mosebacke and Söder Mälarstrand exits.'
);

const domesticDisturbanceTranscript = lines(
  'Dispatch: Unit 18, neighbours report shouting and objects thrown inside flat on Timmermansgatan near Mariatorget.',
  'Officer: Unit 18 outside address, loud arguing audible from stairwell, requesting second unit for safe contact.',
  'Officer: Additional unit arrived, knocking and announcing police.',
  'Female voice: Wait, I am opening, please do not leave.',
  'Officer: Female party at door appears distressed, redness visible on forearm, male still inside kitchen area.',
  'Officer: Separating parties, female moved to hallway with assisting officer.',
  'Male party: We argued about money, nobody hit anybody, I threw a plate into the sink.',
  'Officer: Broken crockery visible on floor, no weapons seen, alcohol containers open on counter.',
  'Female party: He grabbed my arm and blocked the door when I tried to leave.',
  'Dispatch: Social duty officer available by phone if risk assessment indicates need.',
  'Officer: Conducting domestic violence risk screening and photographing minor injury with consent.',
  'Officer: Male advised he will be transported for interview based on allegations and scene evidence.',
  'Officer: Child not present, but overnight safe address arranged with sibling near Zinkensdamm.',
  'Dispatch: Domestic disturbance logged, protective measures and follow-up documented.'
);

const duiTranscript = lines(
  'Dispatch: Unit 27, suspected impaired driver weaving from Folkungagatan toward Skanstullsbron, caller following at distance.',
  'Officer: Unit 27 visual on silver hatchback, speed fluctuating between twenty and fifty, initiating stop by Ringvägen service lane.',
  'Officer: Vehicle stopped safely. Driver slow to respond and window opened after second instruction.',
  'Officer: Strong odour of alcohol from vehicle, open energy drink can in cup holder.',
  'Driver: I only had two beers in Gamla stan hours ago, I am fine to drive home.',
  'Officer: Driver asked to step out for roadside sobriety assessment.',
  'Officer: Balance unsteady during walk-and-turn, eyes bloodshot, speech slightly slurred.',
  'Dispatch: Breathalyser kit confirmed active, nearest transport unit available if arrest made.',
  'Officer: Preliminary breath test indicates over legal limit, reading point four six milligrams per litre.',
  'Driver: I want a second test, this machine must be wrong.',
  'Officer: Driver informed of suspicion for DUI and placed in rear seat without incident.',
  'Officer: Vehicle secured at curb, tow requested from Johanneshov contractor.',
  'Dispatch: Custody desk notified, evidentiary breath testing to follow at station.',
  'Officer: Scene clear, transport departing Skanstull for processing.'
);

export const dashboardActions: DashboardActionCard[] = [
  {
    id: 'pending',
    tone: 'warning',
    eyebrow: '2 Pending',
    title: 'AI Summaries Need Approval',
    description: 'Review the traffic stop and moped pursuit summaries waiting for sign-off',
    cta: 'Review Summaries',
    href: '/reports/traffic-stop-suspicious-vehicle',
  },
  {
    id: 'records',
    tone: 'success',
    eyebrow: '8 Records',
    title: 'Stockholm Söder Incident Archive',
    description: 'Browse recordings, reports, and ID scans from the latest demo set',
    cta: 'Browse Records',
    href: '/recordings',
  },
];

export const recentActivity: RecentItem[] = [
  {
    id: 'dui',
    type: 'report',
    title: 'Suspected DUI - Skanstull',
    meta: 'Mar 12, 00:41  •  Ringvägen service lane by Skanstullsbron',
    status: 'Submitted',
    tone: 'success',
    href: '/reports/suspected-dui-skanstull',
  },
  {
    id: 'assault',
    type: 'recording',
    title: 'Moped Pursuit - Slussen Connector',
    meta: 'Mar 11, 23:58  •  Katarinavägen ramp, Slussen',
    status: 'Needs Review',
    tone: 'warning',
    href: '/recordings/assault-slussen-night-queue',
  },
  {
    id: 'noise',
    type: 'report',
    title: 'Noise Complaint - Residential',
    meta: 'Mar 11, 22:34  •  Åsögatan 14, Södermalm',
    status: 'Submitted',
    tone: 'success',
    href: '/reports/noise-complaint-residential',
  },
  {
    id: 'traffic-stop',
    type: 'recording',
    title: 'Traffic Stop - Suspicious Vehicle',
    meta: 'Mar 11, 18:12  •  Bergsunds strand by Hornstull',
    status: 'Needs Review',
    tone: 'warning',
    href: '/recordings/traffic-stop-suspicious-vehicle',
  },
];

export const idScans: IdScanRecord[] = [
  {
    id: 'sarah-johnson',
    personName: 'ID Verification - Sarah Johnson',
    subtitle: 'Passport verification at Slussen bus interchange',
    alert: false,
    status: 'Clear',
    summary: {
      dateOfBirth: '12 June 1991',
      nationality: 'Sweden',
      sex: 'Female',
      personalNumber: '19910612-8821',
    },
    priorRecords: [],
    extractedProfile: {
      fullName: 'SARAH JOHNSON',
      personalNumber: '19910612-8821',
      surname: 'JOHNSON',
      givenNames: 'SARAH',
      dateOfBirth: '1991-06-12',
      nationality: 'Sweden',
      sex: 'Female',
      dateIssued: '2023-05-09',
      dateExpiry: '2033-05-09',
      issuer: 'Polismyndigheten',
      idReferenceNumber: 'SE-55218',
      categories: 'B',
    },
  },
  {
    id: 'michael-anderson',
    personName: 'ID Verification - Michael Anderson',
    subtitle: 'Driver licence verification near Hornstull with active alert note',
    alert: false,
    status: 'Clear',
    summary: {
      dateOfBirth: '14 February 1988',
      nationality: 'Sweden',
      sex: 'Male',
      personalNumber: '19880214-7714',
    },
    priorRecords: ['Active warrant alert'],
    extractedProfile: {
      fullName: 'MICHAEL ANDERSON',
      personalNumber: '19880214-7714',
      surname: 'ANDERSON',
      givenNames: 'MICHAEL',
      dateOfBirth: '1988-02-14',
      nationality: 'Sweden',
      sex: 'Male',
      dateIssued: '2022-04-12',
      dateExpiry: '2032-04-12',
      issuer: 'Transportstyrelsen',
      idReferenceNumber: 'SE-7714',
      categories: 'B',
    },
  },
];

export const recordings: RecordingRecord[] = [
  {
    id: 'traffic-stop-suspicious-vehicle',
    title: 'Traffic Stop - Suspicious Vehicle',
    date: 'Mar 11, 18:12',
    location: 'Bergsunds strand by Hornstull',
    tags: ['Transcribed', 'Video', 'Audio', 'Needs Review'],
    tone: 'warning',
    href: '/recordings/traffic-stop-suspicious-vehicle',
    detailTitle: 'Traffic Stop - Suspicious Vehicle',
    approvalText: 'AI summary waiting for supervisor approval',
    videoLabel: 'Bodycam Video',
    audioLabel: 'Radio + Curbside Audio',
    transcriptLabel: 'Full Transcript',
    summary: 'A suspicious vehicle stop near Hornstull ended with a clean search, negative sobriety test, and a documented warning for erratic lane control.',
    transcript: trafficStopSoderTranscript,
    videoSrc: trafficStopHornsgatanVideoSrc,
    audioSrc: soderRadioTrafficStopSrc,
  },
  {
    id: 'sigge-id-verification',
    title: 'ID Verification - Sigge Widmark',
    date: 'Mar 11, 12:22',
    location: 'Medborgarplatsen',
    tags: ['Alert'],
    tone: 'primary',
    href: '/id-scan/sigge-widmark',
    detailTitle: 'ID Verification - Sigge Widmark',
    videoLabel: 'ID Verification',
    audioLabel: 'Supporting Audio',
    transcriptLabel: 'Supporting Notes',
    summary: 'Swedish ID scan triggered an alert during a routine stop at Medborgarplatsen.',
    transcript: lines(
      'Routine stop conducted on the square side of Medborgarplatsen.',
      'ID scan returned an alert tied to prior records and prompted manual review.'
    ),
    videoSrc: trafficStopSkanstullVideoSrc,
    audioSrc: trafficStopRadio1Src,
  },
  {
    id: 'traffic-collision-highway-101',
    title: 'Traffic Collision Report - Ringvägen',
    date: 'Mar 11, 19:39',
    location: 'Ringvägen at Skanstull',
    tags: ['Submitted', 'Video', 'Audio'],
    tone: 'success',
    href: '/reports/traffic-collision-highway-101',
    detailTitle: 'Traffic Collision Report - Ringvägen',
    videoLabel: 'Scene Video',
    audioLabel: 'Roadside Audio',
    transcriptLabel: 'Incident Notes',
    summary: 'Collision report completed and approved after two vehicles clipped each other while merging toward Skanstull.',
    transcript: lines(
      'Collision scene documented at Ringvägen and Götgatan.',
      'Witness statements collected before the vehicles were moved from the junction.',
      'Tow assistance cleared the lane and the report was approved for submission.'
    ),
    videoSrc: trafficStopRingvagenVideoSrc,
    audioSrc: trafficStopRadio2Src,
  },
  {
    id: 'noise-complaint-residential',
    title: 'Noise Complaint - Residential',
    date: 'Mar 11, 22:34',
    location: 'Åsögatan 14, Södermalm',
    tags: ['Audio', 'Transcribed', 'Submitted'],
    tone: 'success',
    href: '/reports/noise-complaint-residential',
    detailTitle: 'Noise Complaint - Residential',
    videoLabel: 'No Video Captured',
    audioLabel: 'Doorstep Audio',
    transcriptLabel: 'Case Notes',
    summary: 'A late-night noise complaint on Åsögatan was resolved on scene after officers warned the host and neighbours confirmed the disturbance ended.',
    transcript: noiseComplaintTranscript,
    audioSrc: soderRadioNoiseSrc,
  },
  {
    id: 'shoplifting-incident-store',
    title: 'Vehicle Search - Mariatorget Garage',
    date: 'Mar 11, 10:13',
    location: 'Timmermansgatan access ramp, Mariatorget',
    tags: ['Audio', 'Video', 'Report', 'Submitted'],
    tone: 'success',
    href: '/reports/shoplifting-incident-store',
    detailTitle: 'Vehicle Search - Mariatorget Garage',
    videoLabel: 'Recovered Scooter Clip',
    audioLabel: 'Dispatch Segment',
    transcriptLabel: 'Evidence Transcript',
    summary: 'Patrol located a suspected stolen scooter near Mariatorget, documented identifying marks, and secured the vehicle for forensic follow-up without further escalation.',
    transcript: shopliftingTranscript,
    videoSrc: trafficStopMariatorgetVideoSrc,
    audioSrc: soderRadioRetailSrc,
  },
  {
    id: 'assault-slussen-night-queue',
    title: 'Moped Pursuit - Slussen Connector',
    date: 'Mar 11, 23:58',
    location: 'Katarinavägen ramp, Slussen',
    tags: ['Audio', 'Video', 'Transcribed', 'Needs Review'],
    tone: 'warning',
    href: '/recordings/assault-slussen-night-queue',
    detailTitle: 'Moped Pursuit - Slussen Connector',
    approvalText: 'Supervisor review needed before report submission',
    videoLabel: 'Recovered Scooter Clip',
    audioLabel: 'Dispatch Segment',
    transcriptLabel: 'Pursuit Transcript',
    summary: 'Officers tracked a fleeing scooter from Medborgarplatsen toward Slussen, recovered the vehicle under Katarinavägen, and began a stolen vehicle follow-up.',
    transcript: assaultTranscript,
    videoSrc: trafficStopMariatorgetVideoSrc,
    audioSrc: soderRadioNoiseSrc,
  },
  {
    id: 'domestic-disturbance-mariatorget',
    title: 'Domestic Disturbance - Mariatorget',
    date: 'Mar 11, 21:06',
    location: 'Timmermansgatan near Mariatorget',
    tags: ['Audio', 'Transcribed', 'Submitted'],
    tone: 'success',
    href: '/reports/domestic-disturbance-mariatorget',
    detailTitle: 'Domestic Disturbance - Mariatorget',
    videoLabel: 'Hallway Bodycam',
    audioLabel: 'Officer Radio + Flat Audio',
    transcriptLabel: 'Separated Party Statements',
    summary: 'A domestic disturbance near Mariatorget led to a transport for interview, documented injuries, and safety planning for the reporting party.',
    transcript: domesticDisturbanceTranscript,
    audioSrc: soderRadioDomesticSrc,
  },
  {
    id: 'suspected-dui-skanstull',
    title: 'Suspected DUI - Skanstull',
    date: 'Mar 12, 00:41',
    location: 'Ringvägen service lane by Skanstullsbron',
    tags: ['Audio', 'Transcribed', 'Submitted'],
    tone: 'success',
    href: '/reports/suspected-dui-skanstull',
    detailTitle: 'Suspected DUI - Skanstull',
    videoLabel: 'Dashcam Clip',
    audioLabel: 'Traffic Stop Audio',
    transcriptLabel: 'Custody Transcript',
    summary: 'A suspected impaired driver was stopped near Skanstull, failed roadside testing, and was transported for evidentiary breath analysis.',
    transcript: duiTranscript,
    videoSrc: trafficStopRingvagenVideoSrc,
    audioSrc: soderRadioTrafficStopSrc,
  },
];

export const reports: ReportRecord[] = [
  {
    id: 'traffic-stop-suspicious-vehicle',
    title: 'Traffic Stop - Suspicious Vehicle',
    incidentId: 'INC-2026-612',
    date: 'Mar 11, 18:12',
    location: 'Bergsunds strand by Hornstull',
    status: 'Action Needed',
    href: '/reports/traffic-stop-suspicious-vehicle',
    summaryTitle: 'AI Summary Draft',
    summaryBody:
      'Officer P1 Svensson initiated a suspicious vehicle stop on Bergsunds strand by Hornstull after observing repeated lane drift during the merge from Hornstulls strand. The driver and passenger complied immediately, presented valid identification, and stated they were travelling to a renovation address on Brännkyrkagatan.\n\nDispatch confirmed the vehicle was not stolen and had no warrant hits. A cursory cargo inspection located paint and tools consistent with the occupants’ explanation, and a roadside sobriety check was negative. The stop concluded with a documented field interview and a warning for unsafe lane control.',
    transcript: trafficStopSoderTranscript,
  },
  {
    id: 'noise-complaint-residential',
    title: 'Noise Complaint - Residential',
    incidentId: 'INC-2026-613',
    date: 'Mar 11, 22:34',
    location: 'Åsögatan 14, Södermalm',
    status: 'Submitted',
    approvedLabel: 'Submitted',
    href: '/reports/noise-complaint-residential',
    summaryTitle: 'Submitted AI Summary',
    summaryBody:
      'Officers responded to repeated late-night disturbance calls at Åsögatan 14 on Södermalm. Contact was made with the resident, who acknowledged the music level and balcony activity had disturbed neighbouring flats.\n\nThe host cooperated immediately, reduced the volume, and began clearing guests from the apartment. Neighbours confirmed the disturbance stopped before officers left the building. No offences beyond the noise complaint were observed, so the matter was resolved with a warning and no further enforcement.',
    transcript: noiseComplaintTranscript,
  },
  {
    id: 'shoplifting-incident-store',
    title: 'Vehicle Search - Mariatorget Garage',
    incidentId: 'INC-2026-614',
    date: 'Mar 11, 10:13',
    location: 'Timmermansgatan access ramp, Mariatorget',
    status: 'Submitted',
    approvedLabel: 'Approved',
    href: '/reports/shoplifting-incident-store',
    summaryTitle: 'Submitted AI Summary',
    summaryBody:
      'Patrol checked a parked scooter beside the Mariatorget garage access after a caller reported tampering and a partially covered registration plate. Officers documented frame markings, photographed the folded plate holder, and confirmed the vehicle matched an overnight stolen-vehicle alert from Johanneshov.\n\nThe scooter was recovered without confrontation, nearby CCTV and witness details were secured, and the evidence package was prepared for the follow-up investigator.',
    transcript: shopliftingTranscript,
  },
  {
    id: 'traffic-collision-highway-101',
    title: 'Traffic Collision Report - Ringvägen',
    incidentId: 'INC-2026-615',
    date: 'Mar 11, 19:39',
    location: 'Ringvägen at Skanstull',
    status: 'Submitted',
    approvedLabel: 'Approved',
    href: '/reports/traffic-collision-highway-101',
    summaryTitle: 'Submitted AI Summary',
    summaryBody:
      'Two vehicles clipped each other while merging toward Skanstull on Ringvägen. Officers collected witness statements, documented minor vehicle damage, and coordinated tow assistance to reopen the junction.\n\nNo serious injuries were reported. After debris removal and scene photos, the collision report was approved and submitted.',
    transcript: lines(
      'Driver one statement attached from curbside interview.',
      'Driver two admitted he missed the lane split toward Götgatan.',
      'Tow requested and scene cleared once debris was removed.'
    ),
  },
  {
    id: 'assault-slussen-night-queue',
    title: 'Moped Pursuit - Slussen Connector',
    incidentId: 'INC-2026-616',
    date: 'Mar 11, 23:58',
    location: 'Katarinavägen ramp, Slussen',
    status: 'Action Needed',
    href: '/reports/assault-slussen-night-queue',
    summaryTitle: 'AI Summary Draft',
    summaryBody:
      'Unit 33 attempted a traffic stop on a scooter near Medborgarplatsen after the rider ignored signals and moved evasively through the Söder corridor toward Slussen. Officers maintained a controlled pursuit, documented multiple traffic violations, and recovered the scooter abandoned under Katarinavägen when the rider fled on foot.\n\nInitial checks linked the vehicle to a reported theft from Johanneshov. CCTV requests were sent for the Slussen transit cameras, the scooter was secured for forensic handling, and the suspect search remains open pending identification.',
    transcript: assaultTranscript,
  },
  {
    id: 'domestic-disturbance-mariatorget',
    title: 'Domestic Disturbance - Mariatorget',
    incidentId: 'INC-2026-617',
    date: 'Mar 11, 21:06',
    location: 'Timmermansgatan near Mariatorget',
    status: 'Submitted',
    approvedLabel: 'Approved',
    href: '/reports/domestic-disturbance-mariatorget',
    summaryTitle: 'Submitted AI Summary',
    summaryBody:
      'Police attended a domestic disturbance call on Timmermansgatan near Mariatorget after neighbours reported shouting and objects thrown inside the flat. Officers separated the parties, observed broken crockery, and documented a minor arm injury reported by the female party.\n\nBased on the allegation of restraint and the physical condition of the scene, the male party was transported for interview. Safety planning and a temporary safe address were arranged before officers cleared the location.',
    transcript: domesticDisturbanceTranscript,
  },
  {
    id: 'suspected-dui-skanstull',
    title: 'Suspected DUI - Skanstull',
    incidentId: 'INC-2026-618',
    date: 'Mar 12, 00:41',
    location: 'Ringvägen service lane by Skanstullsbron',
    status: 'Submitted',
    approvedLabel: 'Approved',
    href: '/reports/suspected-dui-skanstull',
    summaryTitle: 'Submitted AI Summary',
    summaryBody:
      'A caller reported a silver hatchback weaving from Folkungagatan toward Skanstull. Officers conducted a traffic stop on the Ringvägen service lane, noted strong signs of intoxication, and obtained a preliminary breath test above the legal threshold.\n\nThe driver was arrested on suspicion of DUI without resistance, the vehicle was secured for towing, and custody was notified for evidentiary breath testing at station.',
    transcript: duiTranscript,
  },
];

export const systemChecks = [
  { label: 'Audio Sensors', enabled: true },
  { label: 'Network Connection', enabled: true },
  { label: 'Voice Output', enabled: true },
  { label: 'Translation Engine', enabled: true },
];
