import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

/**
 * Page path trail. The last item is the current page and is not a link.
 */
const Breadcrumbs = ({ items }) => (
    <nav aria-label="Breadcrumb" className="mb-2">
        <ol className="flex flex-wrap items-center gap-1 text-[12px] text-[#697180]">
            {items.map((item, index) => {
                const isLast = index === items.length - 1;
                return (
                    <li key={`${item.label}-${index}`} className="flex items-center gap-1">
                        {index > 0 && (
                            <ChevronRight size={13} className="text-[#697180] shrink-0" aria-hidden="true" />
                        )}
                        {isLast || !item.to ? (
                            <span
                                aria-current={isLast ? 'page' : undefined}
                                className={isLast ? 'text-[#1B1F27] font-medium' : undefined}
                            >
                                {item.label}
                            </span>
                        ) : (
                            <Link to={item.to} className="hover:text-[#3B54D6] hover:underline">
                                {item.label}
                            </Link>
                        )}
                    </li>
                );
            })}
        </ol>
    </nav>
);

export default Breadcrumbs;
