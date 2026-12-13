/** Privacy policy text, from the AarogyaBuddy content document. [Bracketed] values are placeholders to fill in. */
export type PolicyBlock =
  | { kind: 'p' | 'h'; text: string }
  | { kind: 'ul' | 'contact'; items: { label?: string; text: string }[] };

export interface PolicySection {
  title: string;
  blocks: PolicyBlock[];
}

export const PRIVACY_EFFECTIVE = '15 December 2026';
export const PRIVACY_UPDATED = '31 March 2027';

export const PRIVACY_SECTIONS: PolicySection[] = [
  {
    title: "Introduction",
    blocks: [
      { kind: 'p', text: "At AarogyaBuddy, we understand that personal information, especially medical information, is private and deserves careful handling." },
      { kind: 'p', text: "This Privacy Policy explains how AarogyaBuddy collects, uses, stores and shares information when you visit our website, use our platform or interact with our services." },
      { kind: 'p', text: "Our aim is to make healthcare management simpler while treating the information entrusted to us with care and responsibility." },
      { kind: 'p', text: "AarogyaBuddy is operated by [Legal Company Name], having its registered office at [Registered Office Address] (\"we\", \"us\" or \"our\")." },
      { kind: 'p', text: "By using our website or platform, you acknowledge that you have read this Privacy Policy." },
    ],
  },
  {
    title: "Information We Collect",
    blocks: [
      { kind: 'p', text: "Depending on how you use AarogyaBuddy, we may collect the following categories of information." },
      { kind: 'h', text: "A. Personal Information" },
      { kind: 'ul', items: [
        { text: "Full name" },
        { text: "Mobile number" },
        { text: "Email address" },
        { text: "Age or date of birth" },
        { text: "Gender, where required for the service" },
        { text: "Address and contact details" },
      ] },
      { kind: 'h', text: "B. Healthcare Information" },
      { kind: 'p', text: "Where the relevant features are used, information may include:" },
      { kind: 'ul', items: [
        { text: "Patient registration details" },
        { text: "Appointment and consultation details" },
        { text: "Medical history and health-related information" },
        { text: "Prescriptions and medical reports" },
        { text: "Diagnostic reports and other healthcare documents" },
        { text: "Other information entered by authorised healthcare providers" },
      ] },
      { kind: 'h', text: "C. Doctor and Healthcare Provider Information" },
      { kind: 'ul', items: [
        { text: "Doctor's name and professional details" },
        { text: "Hospital or clinic information" },
        { text: "Staff details and account information" },
        { text: "Work schedules and appointment availability" },
        { text: "Other information required to operate the platform" },
      ] },
      { kind: 'h', text: "D. Technical Information" },
      { kind: 'p', text: "When you visit our website or use our platform, we may collect:" },
      { kind: 'ul', items: [
        { text: "IP address" },
        { text: "Browser and device information" },
        { text: "Login and access records" },
        { text: "Website usage information" },
        { text: "Technical logs and diagnostic information" },
      ] },
      { kind: 'p', text: "We aim to collect information that is relevant to providing and improving our services." },
    ],
  },
  {
    title: "How We Use Your Information",
    blocks: [
      { kind: 'p', text: "Information collected through AarogyaBuddy may be used for the following purposes:" },
      { kind: 'ul', items: [
        { text: "Creating and managing user accounts." },
        { text: "Registering patients on the platform." },
        { text: "Scheduling and managing appointments." },
        { text: "Maintaining patient profiles and medical records." },
        { text: "Supporting communication between authorised healthcare providers and patients." },
        { text: "Managing doctor and staff accounts." },
        { text: "Providing customer support and resolving technical issues." },
        { text: "Maintaining platform security and preventing unauthorised access." },
        { text: "Improving the functionality and performance of our services." },
        { text: "Meeting applicable legal and regulatory requirements." },
      ] },
      { kind: 'p', text: "We will not use personal or medical information for purposes unrelated to the services without an appropriate legal basis." },
    ],
  },
  {
    title: "How Patient Information Is Managed",
    blocks: [
      { kind: 'p', text: "AarogyaBuddy provides technology tools that help hospitals, clinics and doctors manage patient information and their everyday administrative activities." },
      { kind: 'p', text: "When a hospital or clinic uses our platform, it may collect and enter patient information into the system." },
      { kind: 'p', text: "The healthcare provider is generally responsible for determining why patient information is collected and ensuring that it has the necessary authority, notices and permissions to use that information." },
      { kind: 'p', text: "AarogyaBuddy may process this information on behalf of the healthcare provider to operate and maintain the platform, in accordance with the applicable service agreement and law." },
      { kind: 'p', text: "Where AarogyaBuddy collects information directly from patients through its own services, we will explain the relevant purpose and applicable terms at the point of collection." },
    ],
  },
  {
    title: "Sharing of Information",
    blocks: [
      { kind: 'p', text: "We do not make patient medical information publicly available." },
      { kind: 'p', text: "Information may be shared only where necessary for providing our services or where permitted or required by law." },
      { kind: 'p', text: "This may include:" },
      { kind: 'p', text: "Healthcare Providers: Information may be made available to the hospital, clinic or doctor responsible for the relevant patient's care, subject to authorised access." },
      { kind: 'p', text: "Technology Service Providers: We may work with hosting providers, cloud infrastructure providers, security providers and other technology partners who help us operate the platform." },
      { kind: 'p', text: "Customer Support: Relevant information may be accessed by authorised support personnel when required to resolve a service issue." },
      { kind: 'p', text: "Legal and Government Authorities: Information may be disclosed where required by applicable law, a valid legal process or a lawful government request." },
      { kind: 'p', text: "Where third parties process information on our behalf, we will use appropriate contractual and security arrangements." },
      { kind: 'p', text: "We do not authorise third parties to use patient information for unrelated purposes merely because they provide services to us." },
    ],
  },
  {
    title: "Data Storage and Security",
    blocks: [
      { kind: 'p', text: "We take reasonable technical, organisational and operational measures to protect information handled through AarogyaBuddy." },
      { kind: 'p', text: "Depending on the services and systems implemented, these measures may include:" },
      { kind: 'ul', items: [
        { text: "Password-protected accounts and authentication." },
        { text: "Role-based access permissions." },
        { text: "Secure data transmission." },
        { text: "Access monitoring and activity logs." },
        { text: "Regular backups." },
        { text: "Security reviews and system maintenance." },
        { text: "Procedures for identifying and responding to security incidents." },
      ] },
      { kind: 'p', text: "Access to patient information should be limited to authorised persons who require it for their responsibilities." },
      { kind: 'p', text: "Although we take reasonable steps to protect information, no internet-based platform or electronic storage system can be guaranteed to be completely secure." },
    ],
  },
  {
    title: "Data Retention",
    blocks: [
      { kind: 'p', text: "We retain information only for as long as it is reasonably required for the purpose for which it was collected, to provide our services, to meet applicable legal requirements or to resolve disputes." },
      { kind: 'p', text: "Patient medical records may be subject to healthcare record-retention requirements applicable to the relevant hospital or healthcare provider." },
      { kind: 'p', text: "Where information is maintained on behalf of a hospital or clinic, requests for deletion, correction or access may need to be coordinated with that healthcare provider." },
      { kind: 'p', text: "When information is no longer required, it will be deleted, anonymised or otherwise handled in accordance with applicable law and our contractual obligations." },
    ],
  },
  {
    title: "User Rights and Requests",
    blocks: [
      { kind: 'p', text: "Subject to applicable law and the nature of the service, individuals may request:" },
      { kind: 'ul', items: [
        { text: "Information about how their personal information is being used." },
        { text: "Access to their personal information." },
        { text: "Correction of inaccurate or incomplete information." },
        { text: "Deletion of information where legally permitted." },
        { text: "Withdrawal of consent where processing is based on consent." },
        { text: "Assistance with privacy-related complaints." },
      ] },
      { kind: 'p', text: "If your medical records are maintained by a hospital or clinic through AarogyaBuddy, you may need to contact that healthcare provider for requests relating to those records." },
      { kind: 'p', text: "You can also contact us using the details provided in this policy." },
      { kind: 'p', text: "We will review and respond to requests in accordance with applicable law." },
    ],
  },
  {
    title: "Cookies and Website Technologies",
    blocks: [
      { kind: 'p', text: "Our website may use cookies and similar technologies to support essential website functions, remember preferences, understand website usage and improve the user experience." },
      { kind: 'p', text: "You may manage cookies through your browser settings. Where required, we will seek appropriate permission before using non-essential cookies." },
      { kind: 'p', text: "Please refer to our Cookie Policy for further information." },
    ],
  },
  {
    title: "Children's Information",
    blocks: [
      { kind: 'p', text: "Healthcare services may involve information relating to children." },
      { kind: 'p', text: "Where information relating to a child is collected, the applicable parent or lawful guardian requirements and other legal safeguards will be followed." },
      { kind: 'p', text: "We do not intend to collect children's personal information independently where parental or guardian involvement is legally required." },
    ],
  },
  {
    title: "Third-Party Websites and Services",
    blocks: [
      { kind: 'p', text: "Our website or platform may contain links to third-party websites or services." },
      { kind: 'p', text: "These services operate independently and may have their own privacy policies and practices." },
      { kind: 'p', text: "AarogyaBuddy is not responsible for the privacy practices of external websites that we do not operate or control." },
      { kind: 'p', text: "Users are encouraged to review the privacy policies of those services before sharing their information." },
    ],
  },
  {
    title: "Medical and Healthcare Information Disclaimer",
    blocks: [
      { kind: 'p', text: "AarogyaBuddy is a healthcare technology platform designed to support healthcare administration and information management." },
      { kind: 'p', text: "The platform does not replace professional medical advice, diagnosis, treatment or consultation." },
      { kind: 'p', text: "Medical decisions remain the responsibility of qualified healthcare professionals." },
    ],
  },
  {
    title: "Changes to This Privacy Policy",
    blocks: [
      { kind: 'p', text: "We may update this Privacy Policy from time to time to reflect changes in our services, technology, business practices or applicable legal requirements." },
      { kind: 'p', text: "The latest version will be published on our website with the updated date." },
      { kind: 'p', text: "We encourage users to review this page periodically." },
      { kind: 'p', text: "Where required, we will provide appropriate notice of significant changes." },
    ],
  },
  {
    title: "Contact Us",
    blocks: [
      { kind: 'p', text: "If you have questions, requests or concerns regarding this Privacy Policy or the handling of your personal information, you can contact us at:" },
      { kind: 'contact', items: [
        { label: "Operated by", text: "[Legal Company Name]" },
        { label: "Registered address", text: "[Registered Office Address]" },
        { label: "Privacy / grievance contact", text: "[Name and Designation]" },
        { label: "Email", text: "[privacy@aarogyabuddy.com]" },
        { label: "Website", text: "[www.aarogyabuddy.com]" },
      ] },
      { kind: 'p', text: "We will review privacy-related requests and complaints and respond in accordance with applicable law." },
    ],
  },
];
