import { Flag, Hash, Lock, MessageSquare } from 'lucide-react';

const CHANNELS = [
    {
        key: 'chat',
        title: 'Team chat',
        desc: 'Live talk in a workspace or project room.',
        icon: Hash,
    },
    {
        key: 'dm',
        title: 'Direct messages',
        desc: 'Private 1:1 chat with one teammate.',
        icon: Lock,
    },
    {
        key: 'comments',
        title: 'Task comments',
        desc: 'Discussion tied to one task and its history.',
        icon: MessageSquare,
    },
    {
        key: 'announcements',
        title: 'Announcements',
        desc: 'Formal project updates that stay visible.',
        icon: Flag,
    },
];

export const CHANNEL_DESCRIPTIONS = {
    chat: 'Live conversation in a workspace or project room.',
    dm: 'Private 1:1 chat with one teammate.',
    comments: 'Discussion tied to one task. Open a task to comment.',
    announcements: 'Formal project updates that stay visible.',
};

export default function ChannelGuide({ active = null, className = '' }) {
    return (
        <div className={`bg-white border border-[#E3E6EB] rounded-lg p-3 ${className}`}>
            <p className="text-[10px] font-bold text-[#697180] uppercase tracking-wider mb-2">
                Channel guide
            </p>
            <div className="space-y-2">
                {CHANNELS.map(channel => {
                    const Icon = channel.icon;
                    const isActive = active === channel.key;
                    return (
                        <div
                            key={channel.key}
                            className={`flex items-start gap-2 rounded px-1.5 py-1 ${isActive ? 'bg-[#F0F3FE]' : ''}`}
                        >
                            <Icon
                                size={12}
                                className={`mt-0.5 shrink-0 ${isActive ? 'text-[#3B54D6]' : 'text-[#9AA2B1]'}`}
                            />
                            <div className="min-w-0">
                                <p className={`text-[11px] font-semibold ${isActive ? 'text-[#3B54D6]' : 'text-[#1B1F27]'}`}>
                                    {channel.title}
                                </p>
                                <p className="text-[10px] text-[#697180] leading-snug">
                                    {channel.desc}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
