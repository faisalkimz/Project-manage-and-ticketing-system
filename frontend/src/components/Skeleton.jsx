import React from 'react';

const base = 'animate-pulse bg-[#E8EAEE] rounded';

export const Skeleton = ({ className = '', style }) => (
    <div className={`${base} ${className}`} style={style} aria-hidden="true" />
);

export const SkeletonText = ({ lines = 3, className = '' }) => (
    <div className={`space-y-2 ${className}`}>
        {Array.from({ length: lines }).map((_, i) => (
            <Skeleton
                key={i}
                className={`h-3 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`}
            />
        ))}
    </div>
);

export const SkeletonCard = ({ className = '' }) => (
    <div className={`bg-white rounded-xl border border-[#E3E6EB] p-4 ${className}`}>
        <Skeleton className="h-4 w-1/3 mb-3" />
        <Skeleton className="h-3 w-full mb-2" />
        <Skeleton className="h-3 w-5/6 mb-4" />
        <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-6 rounded-full" />
            <Skeleton className="h-3 w-20" />
        </div>
    </div>
);

export const SkeletonAvatar = ({ size = 32, className = '' }) => (
    <Skeleton className={`rounded-full ${className}`} style={{ width: size, height: size }} />
);

export const SkeletonTable = ({ rows = 5, cols = 4, className = '' }) => (
    <div className={`bg-white rounded-xl border border-[#E3E6EB] overflow-hidden ${className}`}>
        <div className="flex gap-4 p-3 border-b border-[#E3E6EB] bg-[#FBFBFC]">
            {Array.from({ length: cols }).map((_, i) => (
                <Skeleton key={i} className="h-3 flex-1" />
            ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
            <div key={r} className="flex gap-4 p-3 border-b border-[#E3E6EB] last:border-b-0">
                {Array.from({ length: cols }).map((_, c) => (
                    <Skeleton key={c} className="h-3 flex-1" />
                ))}
            </div>
        ))}
    </div>
);

export const SkeletonBoard = ({ columns = 3, cardsPerColumn = 3, className = '' }) => (
    <div className={`flex gap-4 overflow-x-auto ${className}`}>
        {Array.from({ length: columns }).map((_, ci) => (
            <div key={ci} className="min-w-[260px] w-[280px] shrink-0">
                <div className="flex items-center justify-between mb-3">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-6 rounded-full" />
                </div>
                <div className="space-y-3">
                    {Array.from({ length: cardsPerColumn }).map((_, i) => (
                        <SkeletonCard key={i} />
                    ))}
                </div>
            </div>
        ))}
    </div>
);

export const SkeletonList = ({ items = 5, className = '' }) => (
    <div className={`space-y-3 ${className}`}>
        {Array.from({ length: items }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-3 bg-white rounded-lg border border-[#E3E6EB]">
                <Skeleton className="h-8 w-8 rounded-full shrink-0" />
                <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                </div>
            </div>
        ))}
    </div>
);

export default Skeleton;