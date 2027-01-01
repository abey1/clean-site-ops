export type SeedBusinessFixture = {
  key: "afc" | "ssc" | "hfc";
  legalName: string;
  tradingName: string;
  businessEmail: string;
  assetTagPrefix: string;
  plan: "BASIC" | "BUSINESS" | "PROFESSIONAL";
  addressLine1: string;
  suburb: string;
  postcode: string;
  owner: { email: string; name: string };
  receptionist: { email: string; name: string };
  supervisors: Array<{ email: string; name: string }>;
  cleanerStart: number;
  cleanerCount: number;
  siteCount: number;
  activeSites: number;
  attendanceTarget: number;
  supplyItems: number;
  supplyRequests: number;
  faults: number;
  publicReports: number;
  conversations: number;
};

export const BUSINESSES: SeedBusinessFixture[] = [
  {
    key: "afc",
    legalName: "Adelaide Fresh Cleaning Services Pty Ltd",
    tradingName: "Adelaide Fresh Cleaning",
    businessEmail: "adelaidefresh@example.com",
    assetTagPrefix: "AFC",
    plan: "BASIC",
    addressLine1: "12 Waymouth Street",
    suburb: "Adelaide",
    postcode: "5000",
    owner: { email: "owner3@example.com", name: "John Mitchell" },
    receptionist: { email: "receptionist3@example.com", name: "Lisa Thompson" },
    supervisors: [
      { email: "supervisor3@example.com", name: "Daniel Taylor" },
      { email: "supervisor4@example.com", name: "Olivia Martin" },
      { email: "supervisor5@example.com", name: "James Walker" },
    ],
    cleanerStart: 3,
    cleanerCount: 15,
    siteCount: 8,
    activeSites: 6,
    attendanceTarget: 450,
    supplyItems: 30,
    supplyRequests: 40,
    faults: 15,
    publicReports: 20,
    conversations: 15,
  },
  {
    key: "ssc",
    legalName: "Southern Sparkle Commercial Cleaning Pty Ltd",
    tradingName: "Southern Sparkle",
    businessEmail: "southernsparkle@example.com",
    assetTagPrefix: "SSC",
    plan: "BUSINESS",
    addressLine1: "80 King William Street",
    suburb: "Adelaide",
    postcode: "5000",
    owner: { email: "owner4@example.com", name: "Sarah Wilson" },
    receptionist: { email: "receptionist4@example.com", name: "Emily Roberts" },
    supervisors: [
      { email: "supervisor6@example.com", name: "Emma Harris" },
      { email: "supervisor7@example.com", name: "David Clark" },
      { email: "supervisor8@example.com", name: "Sophie Lewis" },
      { email: "supervisor9@example.com", name: "Matthew Hall" },
      { email: "supervisor10@example.com", name: "Grace Young" },
    ],
    cleanerStart: 18,
    cleanerCount: 25,
    siteCount: 12,
    activeSites: 10,
    attendanceTarget: 750,
    supplyItems: 40,
    supplyRequests: 60,
    faults: 25,
    publicReports: 30,
    conversations: 25,
  },
  {
    key: "hfc",
    legalName: "Horizon Facility Cleaning Solutions Pty Ltd",
    tradingName: "Horizon Facility Cleaning",
    businessEmail: "horizoncleaning@example.com",
    assetTagPrefix: "HFC",
    plan: "PROFESSIONAL",
    addressLine1: "1 Richmond Road",
    suburb: "Keswick",
    postcode: "5035",
    owner: { email: "owner5@example.com", name: "Michael Anderson" },
    receptionist: { email: "receptionist5@example.com", name: "Jessica Brown" },
    supervisors: [
      { email: "supervisor11@example.com", name: "Benjamin King" },
      { email: "supervisor12@example.com", name: "Chloe Wright" },
      { email: "supervisor13@example.com", name: "Samuel Scott" },
      { email: "supervisor14@example.com", name: "Amelia Green" },
      { email: "supervisor15@example.com", name: "Ethan Baker" },
      { email: "supervisor16@example.com", name: "Mia Adams" },
      { email: "supervisor17@example.com", name: "Lucas Nelson" },
    ],
    cleanerStart: 43,
    cleanerCount: 35,
    siteCount: 16,
    activeSites: 14,
    attendanceTarget: 1050,
    supplyItems: 50,
    supplyRequests: 80,
    faults: 35,
    publicReports: 40,
    conversations: 35,
  },
];
