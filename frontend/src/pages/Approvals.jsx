import { useState } from 'react';
import { Clock, FileText, ClipboardList } from 'lucide-react';
import useAuthStore from '../store/authStore';
import Breadcrumbs from '../components/Breadcrumbs';
import TimeApprovals from './approvals/TimeApprovals';
import WorkApprovals from './approvals/WorkApprovals';
import WeeklyTimesheets from './approvals/WeeklyTimesheets';
import DocumentApprovals from './approvals/DocumentApprovals';
import FormApprovals from './approvals/FormApprovals';

const Approvals = () => {
    const { user } = useAuthStore();
    const canApproveTime = ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'].includes(user?.role);
    const [tab, setTab] = useState('work');

    return (
        <div className="page">
            <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Approvals' }]} />
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                    <p className="eyebrow mb-1">Review</p>
                    <h1 className="page-title">Approvals</h1>
                    <p className="meta mt-0.5">Review project, task, form and time requests.</p>
                </div>
            </header>

            <div className="flex gap-6 border-b border-[#E3E6EB] mb-5 overflow-x-auto scrollbar-hide">
                <button
                    onClick={() => setTab('work')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'work'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    Work approvals
                </button>
                <button
                    onClick={() => setTab('timesheets')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'timesheets'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <Clock size={14} /> Weekly timesheets
                    </span>
                </button>
                <button
                    onClick={() => setTab('documents')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'documents'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <FileText size={14} /> Document approvals
                    </span>
                </button>
                <button
                    onClick={() => setTab('forms')}
                    className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                        tab === 'forms'
                            ? 'border-[#3B54D6] text-[#3B54D6]'
                            : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5">
                        <ClipboardList size={14} /> Form approvals
                    </span>
                </button>
                {canApproveTime && (
                    <button
                        onClick={() => setTab('time')}
                        className={`pb-3 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap ${
                            tab === 'time'
                                ? 'border-[#3B54D6] text-[#3B54D6]'
                                : 'border-transparent text-[#697180] hover:text-[#1B1F27]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <Clock size={14} /> Time entries
                        </span>
                    </button>
                )}
            </div>

            {tab === 'work' && <WorkApprovals canCreate={user?.role !== 'GUEST'} />}
            {tab === 'timesheets' && <WeeklyTimesheets />}
            {tab === 'documents' && <DocumentApprovals canCreate={user?.role !== 'GUEST'} />}
            {tab === 'forms' && <FormApprovals />}
            {tab === 'time' && canApproveTime && <TimeApprovals />}
        </div>
    );
};

export default Approvals;
