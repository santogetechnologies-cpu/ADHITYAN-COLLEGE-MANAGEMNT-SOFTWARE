import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Users, Mail, Phone } from 'lucide-react';

interface HodTeachersTabProps {
  department: string;
  teachers: any[];
}

export function HodTeachersTab({ department, teachers }: HodTeachersTabProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.email || '').toLowerCase().includes(q) ||
        (t.phone || '').toLowerCase().includes(q)
    );
  }, [teachers, search]);

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-700" />
              Department Faculty ({filtered.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Teachers assigned to {department}
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              placeholder="Search teachers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            No teachers found in {department}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 text-xs">
                  <TableHead>Teacher Name</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Assigned Classes</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((t) => {
                  const classes: string[] = Array.isArray(t.assigned_classes)
                    ? t.assigned_classes
                    : t.class_name
                      ? [t.class_name]
                      : [];
                  return (
                    <TableRow key={t.id} className="text-xs">
                      <TableCell>
                        <p className="font-semibold text-slate-900">{t.name}</p>
                        <p className="text-[11px] text-slate-500">{t.department || department}</p>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="flex items-center gap-1 text-slate-700">
                            <Mail className="w-3 h-3 text-slate-400" /> {t.email || '—'}
                          </p>
                          <p className="flex items-center gap-1 text-slate-500">
                            <Phone className="w-3 h-3 text-slate-400" /> {t.phone || '—'}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        {classes.length === 0 ? (
                          <span className="text-slate-400">Not assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {classes.map((c) => (
                              <Badge key={c} variant="outline" className="text-[10px]">
                                {c}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            t.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]'
                              : 'bg-slate-100 text-slate-600 text-[10px]'
                          }
                        >
                          {t.status || 'active'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
