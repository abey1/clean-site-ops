export type SiteFixture = {
  businessKey: "afc" | "ssc" | "hfc";
  siteCode: string;
  siteName: string;
  addressLine1: string;
  suburb: string;
  postcode: string;
  clientName: string;
  contactName: string;
  template: "office" | "medical" | "warehouse" | "retail";
};

const CLIENTS = [
  "Bluewater Property Management",
  "Summit Corporate Services",
  "Evergreen Community Services",
  "Silverline Medical Administration",
  "Coastal Commercial Properties",
  "Oakwood Education Services",
  "Riverstone Logistics",
  "Metro Professional Services",
];

function site(
  businessKey: SiteFixture["businessKey"],
  siteCode: string,
  siteName: string,
  addressLine1: string,
  suburb: string,
  postcode: string,
  index: number,
  template: SiteFixture["template"],
): SiteFixture {
  return {
    businessKey,
    siteCode,
    siteName,
    addressLine1,
    suburb,
    postcode,
    clientName: CLIENTS[index % CLIENTS.length]!,
    contactName: ["Helen Cartwright", "Marcus Feld", "Priya Nand", "Owen Blake"][index % 4]!,
    template,
  };
}

export const SITES: SiteFixture[] = [
  site("afc", "AFC-001", "Northgate Corporate Centre", "25 Grenfell Street", "Adelaide", "5000", 0, "office"),
  site("afc", "AFC-002", "Freshwater Medical Suites", "55 King William Road", "North Adelaide", "5006", 1, "medical"),
  site("afc", "AFC-003", "Prospect Community Offices", "128 Prospect Road", "Prospect", "5082", 2, "office"),
  site("afc", "AFC-004", "Regency Business Hub", "137 Days Road", "Regency Park", "5010", 3, "warehouse"),
  site("afc", "AFC-005", "Gepps Cross Distribution Centre", "750 Main North Road", "Gepps Cross", "5094", 4, "warehouse"),
  site("afc", "AFC-006", "Lakeside Professional Centre", "111 West Lakes Boulevard", "West Lakes", "5021", 5, "office"),
  site("afc", "AFC-007", "Mawson Technology Offices", "50 Mawson Lakes Boulevard", "Mawson Lakes", "5095", 6, "office"),
  site("afc", "AFC-008", "Salisbury Administration Centre", "34 Church Street", "Salisbury", "5108", 7, "office"),
  site("ssc", "SSC-001", "Glenelg Coastal Offices", "7 Moseley Square", "Glenelg", "5045", 0, "office"),
  site("ssc", "SSC-002", "Brighton Wellness Centre", "24 Jetty Road", "Brighton", "5048", 1, "medical"),
  site("ssc", "SSC-003", "Marion Commercial Centre", "297 Diagonal Road", "Oaklands Park", "5046", 2, "retail"),
  site("ssc", "SSC-004", "Edwardstown Logistics Hub", "992 South Road", "Edwardstown", "5039", 3, "warehouse"),
  site("ssc", "SSC-005", "Unley Professional Suites", "181 Unley Road", "Unley", "5061", 4, "office"),
  site("ssc", "SSC-006", "Norwood Corporate Offices", "175 The Parade", "Norwood", "5067", 5, "office"),
  site("ssc", "SSC-007", "Burnside Business Centre", "447 Portrush Road", "Glenside", "5065", 6, "office"),
  site("ssc", "SSC-008", "Mitcham Learning Centre", "119 Belair Road", "Torrens Park", "5062", 7, "office"),
  site("ssc", "SSC-009", "Goodwood Community Hub", "101 Goodwood Road", "Goodwood", "5034", 8, "retail"),
  site("ssc", "SSC-010", "Parkside Administration Centre", "1 Glen Osmond Road", "Parkside", "5063", 9, "office"),
  site("ssc", "SSC-011", "Blackwood Health Offices", "240 Main Road", "Blackwood", "5051", 10, "medical"),
  site("ssc", "SSC-012", "Hallett Cove Retail Offices", "246 Lonsdale Road", "Hallett Cove", "5158", 11, "retail"),
  site("hfc", "HFC-001", "Portside Commercial Centre", "200 Commercial Road", "Port Adelaide", "5015", 0, "office"),
  site("hfc", "HFC-002", "Semaphore Coastal Centre", "14 Semaphore Road", "Semaphore", "5019", 1, "retail"),
  site("hfc", "HFC-003", "Woodville Administration Offices", "72 Woodville Road", "Woodville", "5011", 2, "office"),
  site("hfc", "HFC-004", "Findon Business Park", "303 Grange Road", "Findon", "5023", 3, "warehouse"),
  site("hfc", "HFC-005", "Henley Beach Professional Suites", "378 Seaview Road", "Henley Beach", "5022", 4, "office"),
  site("hfc", "HFC-006", "Adelaide Airport Business Offices", "1 James Schofield Drive", "Adelaide Airport", "5950", 5, "office"),
  site("hfc", "HFC-007", "Mile End Distribution Centre", "121 Railway Terrace", "Mile End", "5031", 6, "warehouse"),
  site("hfc", "HFC-008", "Torrensville Commercial Hub", "162 Henley Beach Road", "Torrensville", "5031", 7, "retail"),
  site("hfc", "HFC-009", "Hindmarsh Operations Centre", "4 Milner Street", "Hindmarsh", "5007", 8, "warehouse"),
  site("hfc", "HFC-010", "Bowden Creative Offices", "5 Third Street", "Bowden", "5007", 9, "office"),
  site("hfc", "HFC-011", "Kilburn Logistics Centre", "400 Churchill Road", "Kilburn", "5084", 10, "warehouse"),
  site("hfc", "HFC-012", "Enfield Community Centre", "540 Regency Road", "Enfield", "5085", 11, "office"),
  site("hfc", "HFC-013", "Modbury Health Suites", "976 North East Road", "Modbury", "5092", 12, "medical"),
  site("hfc", "HFC-014", "Tea Tree Business Centre", "1400 North East Road", "Tea Tree Gully", "5091", 13, "office"),
  site("hfc", "HFC-015", "Elizabeth Corporate Centre", "50 Elizabeth Way", "Elizabeth", "5112", 14, "office"),
  site("hfc", "HFC-016", "Golden Grove Professional Offices", "1037 The Golden Way", "Golden Grove", "5125", 15, "office"),
];

export const ACCESS_INSTRUCTIONS = [
  "Report to reception before commencing the shift.",
  "Cleaning supplies are located in the designated ground-floor storeroom.",
  "Display staff identification while working.",
  "Complete the kitchen and shared office areas before departure.",
  "Contact the assigned supervisor if access is unavailable.",
  "Use the designated staff entrance during evening shifts.",
];
