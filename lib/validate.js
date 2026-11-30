export const ORG_TYPES = ["Hospital or health system", "Clinic or physician group", "Diagnostic lab", "Payer", "Pharma or life sciences", "Digital health company"];
export const INTERESTS = ["Full-stack modernization", "Healthcare software and integration", "Clinical AI", "Data platform and analytics", "Data center and hybrid cloud", "Security and compliance"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);

export function validateLead(input) {
  const d = input && typeof input === "object" ? input : {};
  const lead = {
    name: clean(d.name, 120),
    email: clean(d.email, 200).toLowerCase(),
    organization: clean(d.organization, 200),
    orgType: clean(d.orgType, 80),
    interest: clean(d.interest, 80),
    message: clean(d.message, 4000),
    country: clean(d.country, 80),
  };
  const errors = {};
  if (lead.name.length < 2) errors.name = "Enter your full name.";
  if (!EMAIL.test(lead.email)) errors.email = "Enter a valid work email.";
  if (lead.organization.length < 2) errors.organization = "Enter your organization's name.";
  if (!ORG_TYPES.includes(lead.orgType)) lead.orgType = ORG_TYPES[0];
  if (!INTERESTS.includes(lead.interest)) lead.interest = INTERESTS[0];
  return Object.keys(errors).length ? { errors } : { lead };
}
