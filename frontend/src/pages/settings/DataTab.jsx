import { useState, useEffect, useRef } from 'react';
import {
    User, Bell, Shield, Lock, Save, CheckCircle, CheckCircle2, Mail, Smartphone,
    AlertTriangle, Edit2, Key, CreditCard, Activity, Zap, ExternalLink,
    ChevronRight, ZapOff, Info, Settings as SettingsIcon, X, Upload, Trash2, Camera,
    Globe, Monitor, Tablet, Wifi, Ban, RefreshCw, Plus, Palette, Calendar,
    Users, Download
} from 'lucide-react';
import useAuthStore from '../../store/authStore';
import api from '../../services/api';
import {
    disableNativePush, disablePush, enableNativePush, enablePush,
    getNativePushToken, getPermission, getPushSubscription,
    isNativePushSupported, isPushSupported,
} from '../../services/pushNotifications';
import { nativePlatform } from '../../services/nativeApp';
import { Skeleton } from '../../components/Skeleton';
import { apiUrl, mediaUrl } from '../../services/urls';
import { useToast } from '../../components/Toast';

const DataTab = ({ exportingWorkspace, handleWorkspaceExport, handleWorkspaceImport, importingWorkspace }) => (
    <>
                            <div className="animate-in fade-in duration-300">
                                <h2 className="text-[15px] font-semibold text-[#1B1F27] mb-6">Data Export</h2>
                                <div className="bg-white border border-[#E3E6EB] rounded p-6 max-w-2xl">
                                    <div className="flex items-start gap-4">
                                        <div className="mt-1 text-[#3B54D6]">
                                            <Download size={20} />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-sm font-semibold text-[#1B1F27] mb-1">Download workspace data</h3>
                                            <p className="text-xs text-[#697180] mb-4 leading-relaxed">
                                                Get one JSON file with the projects, tasks, tickets, documents,
                                                wiki pages, comments, time entries and other records you can already
                                                open. Records from private projects you cannot read and from other
                                                companies are not included. Password hashes and access tokens are
                                                never exported.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleWorkspaceExport}
                                                disabled={exportingWorkspace}
                                                className="px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                                            >
                                                <Download size={15} />
                                                {exportingWorkspace ? 'Preparing export...' : 'Download JSON export'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-white border border-[#E3E6EB] rounded p-6 max-w-2xl mt-4">
                                    <div className="flex items-start gap-4">
                                        <div className="mt-1 text-[#3B54D6]">
                                            <Upload size={20} />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-sm font-semibold text-[#1B1F27] mb-1">Import workspace data</h3>
                                            <p className="text-xs text-[#697180] mb-4 leading-relaxed">
                                                Upload a JSON file from this export. Projects, tasks, tickets,
                                                wiki pages and the other work records become new records in your
                                                company. Existing records are not changed. Documents, comments and
                                                time entries are not imported.
                                            </p>
                                            <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#3B54D6] hover:bg-[#2E42B4] text-white rounded text-sm font-semibold cursor-pointer">
                                                <Upload size={15} />
                                                {importingWorkspace ? 'Importing...' : 'Import JSON file'}
                                                <input
                                                    type="file"
                                                    accept="application/json,.json"
                                                    className="sr-only"
                                                    aria-label="Import workspace JSON file"
                                                    onChange={handleWorkspaceImport}
                                                    disabled={importingWorkspace}
                                                />
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
    </>
);

export default DataTab;
