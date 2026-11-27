import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { BookOpen, Users, TrendingUp, Clock, Loader2, Library } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

export const LibraryAnalytics = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalBooks: 0,
    activeReaders: 0,
    returnRate: 0,
    avgReadingDays: 0
  });

  const [readingTrends, setReadingTrends] = useState<Array<{ month: string; borrowed: number; returned: number }>>([]);
  const [genreDistribution, setGenreDistribution] = useState<Array<{ title: string; count: number; color: string }>>([]);

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const [books, issues, circulations] = await Promise.all([
        db.getLibraryBooks(),
        db.getIssuedBooks(),
        db.getLibraryCirculation(),
      ]);

      const combinedRecords = [
        ...(issues || []).map((i: any) => ({
          readerKey: i.user_id || i.student_id || i.student_name,
          isReturned: i.status === 'Returned' || !!i.return_date,
          issueDate: i.issue_date,
          returnDate: i.return_date,
          dueDate: i.due_date,
        })),
        ...(circulations || []).map((c: any) => ({
          readerKey: c.user_id || c.user_name,
          isReturned: c.status === 'Returned' || !!c.return_date,
          issueDate: c.issue_date,
          returnDate: c.return_date,
          dueDate: c.due_date,
        })),
      ];

      const totalCopies = (books || []).reduce((sum, b) => sum + Number(b.total_copies || 1), 0);
      const activeBorrowers = new Set(
        combinedRecords.filter(r => !r.isReturned && r.readerKey).map(r => r.readerKey)
      ).size;
      const returnedCount = combinedRecords.filter(r => r.isReturned).length;
      const totalIssues = combinedRecords.length;
      const returnPct = totalIssues > 0 ? Math.round((returnedCount / totalIssues) * 100) : 0;

      let totalDays = 0;
      let countedDays = 0;
      combinedRecords.forEach((r) => {
        if (r.issueDate && (r.returnDate || r.dueDate)) {
          const start = new Date(r.issueDate).getTime();
          const end = new Date(r.returnDate || r.dueDate).getTime();
          if (Number.isFinite(start) && Number.isFinite(end)) {
            const days = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
            totalDays += days;
            countedDays++;
          }
        }
      });
      const avgDays = countedDays > 0 ? Number((totalDays / countedDays).toFixed(1)) : 0;

      setStats({
        totalBooks: totalCopies,
        activeReaders: activeBorrowers,
        returnRate: returnPct,
        avgReadingDays: avgDays
      });

      // Genre / Category distribution from actual books
      const genreMap = new Map<string, number>();
      (books || []).forEach(b => {
        const genre = (b.category || 'Uncategorized').trim();
        genreMap.set(genre, (genreMap.get(genre) || 0) + Number(b.total_copies || 1));
      });

      const colors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899'];
      const genreList: Array<{ title: string; count: number; color: string }> = [];
      let cIdx = 0;
      genreMap.forEach((count, title) => {
        genreList.push({ title, count, color: colors[cIdx % colors.length] });
        cIdx++;
      });
      setGenreDistribution(genreList);

      // Monthly trends from actual book issues + library circulation (chronological)
      const monthMap = new Map<string, { label: string; borrowed: number; returned: number }>();
      combinedRecords.forEach((r) => {
        if (r.issueDate) {
          const d = new Date(r.issueDate);
          if (!Number.isFinite(d.getTime())) return;
          const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const label = d.toLocaleString('default', { month: 'short', year: '2-digit' });
          if (!monthMap.has(sortKey)) monthMap.set(sortKey, { label, borrowed: 0, returned: 0 });
          monthMap.get(sortKey)!.borrowed++;
          if (r.isReturned) monthMap.get(sortKey)!.returned++;
        }
      });

      const trends = Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, val]) => ({ month: val.label, borrowed: val.borrowed, returned: val.returned }));
      setReadingTrends(trends);

    } catch (err) {
      console.warn('Failed to load library analytics:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useRealtimeSubscription({ table: 'library_books', onChange: loadAnalytics, onReconnect: loadAnalytics });
  useRealtimeSubscription({ table: 'book_issues', onChange: loadAnalytics, onReconnect: loadAnalytics });
  useRealtimeSubscription({ table: 'library_circulation', onChange: loadAnalytics, onReconnect: loadAnalytics });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6 text-center">
            <BookOpen className="h-8 w-8 mx-auto text-primary mb-2" />
            <p className="text-2xl font-bold">{loading ? '-' : stats.totalBooks.toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">Total Books</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <Users className="h-8 w-8 mx-auto text-emerald-600 mb-2" />
            <p className="text-2xl font-bold">{loading ? '-' : stats.activeReaders.toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">Active Readers</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <TrendingUp className="h-8 w-8 mx-auto text-amber-600 mb-2" />
            <p className="text-2xl font-bold">{loading ? '-' : `${stats.returnRate}%`}</p>
            <p className="text-sm text-muted-foreground">Return Rate</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <Clock className="h-8 w-8 mx-auto text-blue-600 mb-2" />
            <p className="text-2xl font-bold">{loading ? '-' : stats.avgReadingDays}</p>
            <p className="text-sm text-muted-foreground">Avg Reading Days</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Circulation Trends</CardTitle>
            <CardDescription>Real-time record of book loans and returns by month</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center items-center h-60">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : readingTrends.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-60 text-center text-sm text-muted-foreground border rounded-lg">
                <BookOpen className="w-8 h-8 text-muted-foreground/40 mb-2" />
                <p className="font-semibold text-foreground/80">No Book Circulation Records</p>
                <p className="text-xs text-muted-foreground mt-0.5">Circulation trends will appear once books are issued to students.</p>
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={readingTrends}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="borrowed" fill="#3b82f6" name="Borrowed" />
                    <Bar dataKey="returned" fill="#22c55e" name="Returned" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Genre / Category Distribution</CardTitle>
            <CardDescription>Breakdown of catalog inventory across book genres &amp; categories</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center items-center h-60">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : genreDistribution.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-60 text-center text-sm text-muted-foreground border rounded-lg">
                <Library className="w-8 h-8 text-muted-foreground/40 mb-2" />
                <p className="font-semibold text-foreground/80">No Books in Catalog</p>
                <p className="text-xs text-muted-foreground mt-0.5">Genre distribution chart will render as books are cataloged.</p>
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={genreDistribution}
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="count"
                      nameKey="title"
                      label={({ title, count }) => `${title} (${count})`}
                    >
                      {genreDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
