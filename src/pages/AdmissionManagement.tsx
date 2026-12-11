import { useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApplicationPortal } from '@/components/admission/ApplicationPortal';
import { DocumentVerification } from '@/components/admission/DocumentVerification';
import { EntranceTest } from '@/components/admission/EntranceTest';
import { MeritList } from '@/components/admission/MeritList';
import { AdmissionFees } from '@/components/admission/AdmissionFees';
import { AdmissionSetup } from '@/components/admission/AdmissionSetup';
import { useAuth } from '@/context/AuthContext';
import { FileText, CheckCircle, PenTool, Trophy, CreditCard, Settings2 } from 'lucide-react';

const AdmissionManagement = () => {
  const { user } = useAuth();
  const canConfigure = user?.role === 'admin' || user?.role === 'principal';
  return (
    <Navigation className="min-h-screen bg-slate-50">
      <main className="container mx-auto px-4 py-6 space-y-6">
        <div className="bg-white border border-[#304B8E]/15 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#304B8E] text-white flex items-center justify-center shrink-0 shadow-xs">
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#304B8E] tracking-tight">Admission Management</h1>
              <p className="text-xs text-[#304B8E]/70 mt-0.5">
                Complete admission workflow from application &amp; verification to merit list and fee settlement
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#83D7EA]/30 text-[#304B8E] border border-[#83D7EA]">
              <span className="w-2 h-2 rounded-full bg-[#4688BD]" />
              Live Admissions
            </span>
          </div>
        </div>

        <Tabs defaultValue="applications" className="w-full">
          <TabsList className={`grid w-full h-auto p-1.5 bg-white border border-[#304B8E]/15 rounded-2xl shadow-2xs gap-1 ${canConfigure ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-5'}`}>
            <TabsTrigger value="applications" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
              <FileText className="h-4 w-4" />
              <span>Applications</span>
            </TabsTrigger>
            <TabsTrigger value="verification" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
              <CheckCircle className="h-4 w-4" />
              <span>Verification</span>
            </TabsTrigger>
            <TabsTrigger value="entrance" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
              <PenTool className="h-4 w-4" />
              <span>Entrance Test</span>
            </TabsTrigger>
            <TabsTrigger value="merit" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
              <Trophy className="h-4 w-4" />
              <span>Merit List</span>
            </TabsTrigger>
            <TabsTrigger value="fees" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
              <CreditCard className="h-4 w-4" />
              <span>Fees</span>
            </TabsTrigger>
            {canConfigure && (
              <TabsTrigger value="setup" className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold data-[state=active]:bg-[#304B8E] data-[state=active]:text-white transition-all">
                <Settings2 className="h-4 w-4" />
                <span>Setup</span>
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="applications" className="mt-6">
            <ApplicationPortal />
          </TabsContent>

          <TabsContent value="verification" className="mt-6">
            <DocumentVerification />
          </TabsContent>

          <TabsContent value="entrance" className="mt-6">
            <EntranceTest />
          </TabsContent>

          <TabsContent value="merit" className="mt-6">
            <MeritList />
          </TabsContent>

          <TabsContent value="fees" className="mt-6">
            <AdmissionFees />
          </TabsContent>

          {canConfigure && (
            <TabsContent value="setup" className="mt-6">
              <AdmissionSetup />
            </TabsContent>
          )}
        </Tabs>
      </main>
    </Navigation>
  );
};

export default AdmissionManagement;