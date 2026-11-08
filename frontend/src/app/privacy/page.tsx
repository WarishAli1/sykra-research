import type { Metadata } from "next";
import LegalLayout, { LEGAL_CONTACT_EMAIL } from "@/components/LegalLayout";
import type { LegalSection } from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Privacy Policy | Sykra Research",
  description: "How Sykra Research collects, uses and protects your information.",
};

const sections: LegalSection[] = [
  {
    heading: "Information we collect",
    blocks: [
      "We collect only what we need to run the research workspace for you.",
      { list: [
        "Account information: your name, email address and profile picture, which we receive when you sign up or sign in, including from a third-party sign-in provider if you choose one.",
        "Content you provide: questions and chat messages, documents you upload (such as PDFs), and the reports, diagrams, sessions and settings you create or save in the Service.",
        "Usage and device information: the pages and features you use, timestamps, IP address, browser type, device information and error logs.",
        "Cookies and similar technologies: used to keep you signed in and to remember preferences (see Cookies below).",
      ] },
      "We do not knowingly collect payment card details through the Service. If paid plans are introduced, payments will be handled by a third-party payment processor under its own privacy policy.",
    ],
  },
  {
    heading: "How we use information",
    blocks: [
      "We use your information to:",
      { list: [
        "provide, operate and secure the Service;",
        "process your questions, retrieve literature, and generate answers, reports and diagrams;",
        "save your work, sessions and history so you can return to them;",
        "diagnose problems, prevent abuse and keep the Service reliable;",
        "send service notices such as security alerts and important changes;",
        "improve the Service using aggregated or de-identified usage information; and",
        "comply with legal obligations and enforce our Terms and Conditions.",
      ] },
    ],
  },
  {
    heading: "AI processing and literature sources",
    blocks: [
      "To answer your questions, Sykra sends the text needed for your request, such as your question and relevant excerpts of your documents, to AI model providers that generate responses on our behalf.",
      "To find papers, search queries derived from your question may be sent to scholarly services including OpenAlex, arXiv and Europe PMC. These providers process data under their own terms and privacy policies.",
      "We do not use your uploaded documents, chats or generated reports to train public AI models.",
      "AI output can contain errors. Please review it before relying on it, as described in our Terms and Conditions.",
    ],
  },
  {
    heading: "How we share information",
    blocks: [
      "We do not sell your personal information. We share it only in these situations:",
      { list: [
        "Service providers that help us operate Sykra, such as hosting, database, authentication, analytics and AI providers, who are permitted to use the data only to provide services to us.",
        "Legal and safety reasons, when we believe disclosure is required by law or is necessary to protect the rights, safety or property of users, Sykra or others.",
        "Business transfers, if Sykra is involved in a merger, acquisition or sale of assets. We will tell you if your information becomes subject to a different privacy policy.",
        "At your direction, for example when you export a report or share your work.",
      ] },
    ],
  },
  {
    heading: "Legal bases for processing",
    blocks: [
      "If you are in the European Economic Area or the United Kingdom, we rely on these legal bases: performance of our contract with you (providing the Service), our legitimate interests (securing and improving the Service), your consent (where we ask for it, which you can withdraw at any time), and compliance with legal obligations.",
    ],
  },
  {
    heading: "Retention and deletion",
    blocks: [
      "We keep your information while your account is active and as long as needed to provide the Service. You can delete chats, files, reports and diagrams from within the Service.",
      "If you ask us to delete your account, we will delete or anonymize your personal information within a reasonable time, except where we must keep it for legal, security or backup reasons.",
    ],
  },
  {
    heading: "Security",
    blocks: [
      "We use reasonable technical and organizational measures to protect your information, including encryption in transit and access controls. No method of transmission or storage is completely secure, so we cannot guarantee absolute security. Please use a strong, unique password and keep your sign-in details private.",
    ],
  },
  {
    heading: "Your rights and choices",
    blocks: [
      "Depending on where you live, you may have the right to access, correct, delete or export your personal information, to object to or restrict certain processing, and to withdraw consent.",
      `To exercise these rights, use the controls in the Service where available or email us at ${LEGAL_CONTACT_EMAIL}. We may need to verify your identity before we act on a request, and we will respond within the time required by applicable law.`,
    ],
  },
  {
    heading: "Cookies",
    blocks: [
      "We use cookies and similar technologies that are necessary to keep you signed in, protect your account and remember settings such as your theme. We may also use privacy-conscious analytics to understand how the Service is used. You can control cookies through your browser settings, but disabling essential cookies may stop parts of the Service from working.",
    ],
  },
  {
    heading: "Children",
    blocks: [
      "Sykra is not directed to children under 16, and we do not knowingly collect personal information from them. If you believe a child has given us personal information, contact us and we will delete it.",
    ],
  },
  {
    heading: "International transfers",
    blocks: [
      "Our providers may process information in countries other than your own. Where required, we use appropriate safeguards so that your information receives a comparable level of protection.",
    ],
  },
  {
    heading: "Changes to this policy",
    blocks: [
      "We may update this Privacy Policy from time to time. When we make material changes we will update the date above and, where appropriate, notify you in the Service or by email. Your continued use of the Service after a change means you accept the updated policy.",
    ],
  },
  {
    heading: "Contact us",
    blocks: [
      `If you have questions about this Privacy Policy or how we handle your information, contact us at ${LEGAL_CONTACT_EMAIL}.`,
    ],
  },
];

export default function PrivacyPage() {
  return <LegalLayout
    title="Privacy Policy"
    updated="November 5, 2026"
    intro="This Privacy Policy explains how Sykra Research (“Sykra”, “we”, “us”) collects, uses and protects information when you use our website and research workspace (the “Service”). By using the Service you agree to the practices described here."
    sections={sections}
    otherHref="/terms"
    otherLabel="Terms and Conditions"
  />;
}