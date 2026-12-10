import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Phone, Mail, Building2 } from 'lucide-react';
import { useInstitutionContacts } from '@/hooks/useInstitutionContacts';
import {
  formatTelHref,
  formatMailtoHref,
  hasContactDetails,
  resolveDepartmentContact,
  InstitutionOfficeContact,
} from '@/services/institutionContactService';

interface InstitutionContactsDirectoryProps {
  /** Optional department/course name to highlight its dedicated office contact */
  department?: string | null;
  compact?: boolean;
  title?: string;
}

function ContactRow({
  badge,
  office,
}: {
  badge?: string;
  office: InstitutionOfficeContact;
}) {
  const telHref = formatTelHref(office.mobile);
  const mailHref = formatMailtoHref(office.email);

  return (
    <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-sm text-foreground">
          {office.officeName || badge || 'Institutional Office'}
        </span>
        {badge && (
          <Badge variant="outline" className="text-[10px]">
            {badge}
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {office.mobile && telHref && (
          <a
            href={telHref}
            className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>{office.mobile}</span>
          </a>
        )}
        {office.email && mailHref && (
          <a
            href={mailHref}
            className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>{office.email}</span>
          </a>
        )}
      </div>
    </div>
  );
}

export function InstitutionContactsDirectory({
  department,
  compact = false,
  title = 'Institutional Contact Directory',
}: InstitutionContactsDirectoryProps) {
  const { contacts, loading } = useInstitutionContacts();

  const deptContact = resolveDepartmentContact(contacts, department);
  const hasPrincipal = hasContactDetails(contacts.principalOffice);
  const hasReception = hasContactDetails(contacts.receptionistDesk);
  const allDeptEntries = Object.values(contacts.departmentOffices || {}).filter(hasContactDetails);
  const visibleDepts = department
    ? (deptContact ? [deptContact] : [])
    : allDeptEntries;
  const visibleOthers = (contacts.otherOffices || []).filter(hasContactDetails);

  const hasAny = hasPrincipal || hasReception || visibleDepts.length > 0 || visibleOthers.length > 0;

  if (loading) return null;
  if (!hasAny) {
    return (
      <Card>
        <CardHeader className={compact ? 'pb-2' : undefined}>
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            {title}
          </CardTitle>
          <CardDescription className="text-xs">
            No institutional contact details have been configured by Admin yet.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className={compact ? 'pb-3' : undefined}>
        <CardTitle className="text-base flex items-center gap-2">
          <Building2 className="h-4 w-4 text-primary" />
          {title}
        </CardTitle>
        <CardDescription className="text-xs">
          Click any phone number to dial or email address to compose a message.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {hasPrincipal && (
          <ContactRow badge="Principal / Dean" office={contacts.principalOffice} />
        )}
        {hasReception && (
          <ContactRow badge="Receptionist Desk" office={contacts.receptionistDesk} />
        )}
        {visibleDepts.map((d, idx) => (
          <ContactRow
            key={`${d.departmentName}-${idx}`}
            badge={d.departmentName || 'Department Office'}
            office={d}
          />
        ))}
        {visibleOthers.map((o) => (
          <ContactRow key={o.id} badge="Institutional Office" office={o} />
        ))}
      </CardContent>
    </Card>
  );
}
