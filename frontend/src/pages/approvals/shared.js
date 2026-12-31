const unwrapList = (response) => {
    const data = response?.data;
    return Array.isArray(data) ? data : (data?.results || []);
};

const errorMessage = (error, fallback) => {
    const data = error?.response?.data;
    if (!data) return fallback;
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data[0] || fallback;
    return (
        data.detail
        || data.error
        || data.task?.[0]
        || data.project?.[0]
        || data.non_field_errors?.[0]
        || fallback
    );
};

const formatDate = (value) => {
    if (!value) return '—';
    return new Date(value).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

const formatWeek = (value) => {
    if (!value) return '—';
    return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric',
    });
};

const APPROVAL_STATUS_STYLE = {
    PENDING: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
    CANCELLED: 'bg-[#EEF0F4] text-[#4B5563]',
};

const SHEET_STATUS_STYLE = {
    DRAFT: 'bg-[#EEF0F4] text-[#4B5563]',
    SUBMITTED: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
};


const DOC_STATUS_STYLE = {
    PENDING: 'bg-[#FBF6E7] text-[#8A6218]',
    APPROVED: 'bg-[#E6F4EC] text-[#1F6B4A]',
    REJECTED: 'bg-[#FBEAE7] text-[#9E3523]',
    CANCELLED: 'bg-[#EEF0F4] text-[#4B5563]',
};


export { unwrapList, errorMessage, formatDate, formatWeek, APPROVAL_STATUS_STYLE, SHEET_STATUS_STYLE, DOC_STATUS_STYLE };
