import type { Metadata } from "next";
import LegalLayout, { LEGAL_CONTACT_EMAIL } from "@/components/LegalLayout";
import type { LegalSection } from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Terms and Conditions | Sykra Research",
  description: "The terms that apply when you use Sykra Research.",
};

const sections: LegalSection[] = [
  {
    heading: "Acceptance of these terms",
    blocks: [
      "By creating an account or using Sykra Research (the “Service”), you agree to these Terms and Conditions and to our Privacy Policy. If you do not agree, do not use the Service. If you use the Service on behalf of an organization, you confirm that you have authority to bind it to these terms.",
    ],
  },
  {
    heading: "The Service",
    blocks: [
      "Sykra is a research workspace that helps you discover academic literature, ask questions grounded in papers and your own documents, generate and edit reports, explore a knowledge graph, and create diagrams. Features may change, be added or be removed over time.",
    ],
  },
  {
    heading: "Eligibility and accounts",
    blocks: [
      "You must be at least 16 years old, or the age of digital consent in your country if higher, to use the Service. You are responsible for the accuracy of the information you give us, for keeping your sign-in details secure, and for all activity under your account. Tell us promptly if you suspect unauthorized access.",
    ],
  },
  {
    heading: "Your content",
    blocks: [
      "You keep ownership of the documents you upload and the questions, reports and diagrams you create (“Your Content”).",
      "You grant Sykra a limited, worldwide, non-exclusive licence to host, process and display Your Content solely to operate and provide the Service to you, including sending the necessary text to AI and literature-search providers as described in our Privacy Policy.",
      "You are responsible for Your Content. You confirm that you have the rights needed to upload it and that doing so does not infringe anyone else’s rights or break the law. Do not upload documents you are not permitted to share, such as material under a confidentiality obligation you cannot honour.",
    ],
  },
  {
    heading: "Acceptable use",
    blocks: [
      "You agree not to:",
      { list: [
        "use the Service for anything unlawful, harmful, fraudulent or deceptive;",
        "upload malware or attempt to disrupt, probe or gain unauthorized access to the Service or its infrastructure;",
        "scrape, copy or resell the Service or its output at scale, or use automated means to overload it;",
        "circumvent usage limits, security features or access controls;",
        "use the Service to infringe intellectual property, privacy or other rights; or",
        "present generated text as your own original research in a setting where that would breach academic integrity rules.",
      ] },
    ],
  },
  {
    heading: "AI output and citations",
    blocks: [
      "Sykra uses AI models and automated validation to produce answers and citations. Despite our efforts, output can be incomplete, outdated or wrong, and a citation may not fully support the claim it is attached to.",
      "You are responsible for verifying important conclusions against the original sources before you rely on, publish or submit them. Output is provided for research assistance and is not professional, medical, legal or financial advice.",
    ],
  },
  {
    heading: "Third-party sources and services",
    blocks: [
      "The Service retrieves information from third-party scholarly sources such as OpenAlex, arXiv and Europe PMC, and relies on third-party providers for hosting and AI processing. Papers and metadata belong to their respective authors, publishers and rights holders, and their use may be subject to separate licences. We do not control third-party content and are not responsible for it.",
    ],
  },
  {
    heading: "Our intellectual property",
    blocks: [
      "The Service, including its software, design, branding and documentation, is owned by Sykra Research and its licensors and is protected by intellectual property laws. These terms give you a limited, revocable, non-transferable right to use the Service for your own research. They do not give you ownership of any part of the Service.",
    ],
  },
  {
    heading: "Plans, availability and changes",
    blocks: [
      "We may offer free and paid plans, each with its own limits, which may change over time. We aim to keep the Service available but do not guarantee uninterrupted or error-free operation, and we may modify, suspend or discontinue features with reasonable notice where practical.",
    ],
  },
  {
    heading: "Suspension and termination",
    blocks: [
      "You may stop using the Service and delete your account at any time. We may suspend or terminate your access if you breach these terms, put the Service or other users at risk, or if required by law. On termination your right to use the Service ends, and we will handle your information as described in our Privacy Policy. Sections that by their nature should survive termination will do so.",
    ],
  },
  {
    heading: "Disclaimers",
    blocks: [
      "To the fullest extent permitted by law, the Service is provided “as is” and “as available”, without warranties of any kind, whether express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement.",
    ],
  },
  {
    heading: "Limitation of liability",
    blocks: [
      "To the fullest extent permitted by law, Sykra and its operators will not be liable for any indirect, incidental, special, consequential or punitive damages, or for loss of data, profits, reputation or academic standing, arising from your use of the Service. Our total liability for any claim relating to the Service is limited to the greater of the amount you paid us in the twelve months before the claim or fifty US dollars. Nothing in these terms limits liability that cannot be limited by law.",
    ],
  },
  {
    heading: "Indemnification",
    blocks: [
      "You agree to indemnify and hold harmless Sykra and its operators from claims, damages and expenses (including reasonable legal fees) arising from Your Content, your misuse of the Service, or your breach of these terms.",
    ],
  },
  {
    heading: "Governing law and disputes",
    blocks: [
      "These terms are governed by the laws of the jurisdiction in which the operator of Sykra Research is established, without regard to conflict of law rules. Before starting a formal dispute, please contact us so we can try to resolve it informally. Courts in that jurisdiction will have exclusive jurisdiction, except where mandatory consumer law in your country gives you the right to bring a claim locally.",
    ],
  },
  {
    heading: "Changes to these terms",
    blocks: [
      "We may update these terms from time to time. When we make material changes we will update the date above and, where appropriate, notify you in the Service or by email. Continuing to use the Service after a change means you accept the updated terms.",
    ],
  },
  {
    heading: "Contact us",
    blocks: [
      `Questions about these Terms and Conditions can be sent to ${LEGAL_CONTACT_EMAIL}.`,
    ],
  },
];

export default function TermsPage() {
  return <LegalLayout
    title="Terms and Conditions"
    updated="November 5, 2026"
    intro="These Terms and Conditions govern your access to and use of Sykra Research (“Sykra”, “we”, “us”), including our website and research workspace. Please read them carefully."
    sections={sections}
    otherHref="/privacy"
    otherLabel="Privacy Policy"
  />;
}