import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { filterOptions, normalizeSearch } from '../../shared/search.js'

// Searchable pick list (combobox pattern): click or type to open, typing filters, arrows and Enter to choose.
// multiple: chosen items appear as removable labels. onCreate: offers to add a brand that is not in the list.
function BrandCombobox({ label, options, value, onChange, multiple = false, placeholder = 'Typ of kies een merk', onCreate, disabled }) {
  const id = useId()
  const listId = `${id}-list`
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const selectedIds = multiple ? value : value ? [value] : []
  const selected = selectedIds.map((selectedId) => options.find((option) => option.id === selectedId)).filter(Boolean)
  const available = multiple ? options.filter((option) => !selectedIds.includes(option.id)) : options
  const filtered = filterOptions(available, query)
  const trimmed = query.trim()
  // Adding a new brand is only offered when nothing in the list matches what was typed.
  const canCreate =
    Boolean(onCreate) &&
    trimmed.length >= 2 &&
    filtered.length === 0 &&
    !options.some((option) => normalizeSearch(option.name) === normalizeSearch(trimmed))
  const items = canCreate ? [...filtered, { id: '__create__', name: trimmed, create: true }] : filtered

  function openList() {
    if (disabled) return
    setOpen(true)
    setActive(0)
  }

  async function choose(item) {
    if (!item) return
    let chosen = item
    if (item.create) {
      chosen = await onCreate(item.name)
      if (!chosen) return
    }
    if (multiple) {
      onChange([...selectedIds, chosen.id])
      setQuery('')
      setActive(0)
      inputRef.current?.focus()
    } else {
      onChange(chosen.id)
      setQuery('')
      setOpen(false)
    }
  }

  function remove(removeId) {
    onChange(selectedIds.filter((selectedId) => selectedId !== removeId))
    inputRef.current?.focus()
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openList()
      else setActive((index) => Math.min(index + 1, items.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      if (open && items[active]) {
        event.preventDefault()
        choose(items[active])
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        setOpen(false)
        setQuery('')
      }
    } else if (event.key === 'Backspace' && multiple && query === '' && selectedIds.length > 0) {
      remove(selectedIds[selectedIds.length - 1])
    }
  }

  // Keep the highlighted option visible while moving with the arrow keys.
  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, id])

  // In single mode the input shows the chosen brand until the user starts typing.
  const inputValue = multiple || open ? query : (selected[0]?.name ?? '')
  const activeId = open && items[active] ? `${id}-option-${active}` : undefined

  return (
    <div className="grid gap-1.5">
      <label htmlFor={`${id}-input`} className="text-sm font-medium text-ink-700">
        {label}
      </label>
      {multiple && selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`Gekozen: ${label.toLowerCase()}`}>
          {selected.map((option) => (
            <li key={option.id} className="inline-flex items-center gap-1 rounded-full border border-flare-200 bg-flare-50 py-1 pl-3 pr-1 text-sm font-medium text-flare-900">
              {option.name}
              <button
                type="button"
                onClick={() => remove(option.id)}
                aria-label={`${option.name} verwijderen`}
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-flare-100 focus-visible:ring-offset-flare-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          placeholder={multiple && selected.length > 0 ? 'Nog een merk toevoegen' : placeholder}
          value={inputValue}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={openList}
          onClick={openList}
          onBlur={() => {
            setOpen(false)
            setQuery('')
          }}
          onKeyDown={onKeyDown}
          className="w-full min-w-0 rounded-lg border border-ink-200 bg-white py-3 pl-4 pr-10 text-base text-ink-900 shadow-base placeholder:text-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 sm:text-sm"
        />
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-500" aria-hidden="true" />
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            aria-multiselectable={multiple || undefined}
            className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-ink-100 bg-white py-1 shadow-floating"
          >
            {items.length === 0 ? (
              <li className="px-4 py-3 text-sm text-ink-500">Geen merk gevonden.</li>
            ) : (
              items.map((item, index) => (
                <li
                  key={item.id}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // mousedown instead of click: choosing must happen before the input loses focus.
                  onMouseDown={(event) => {
                    event.preventDefault()
                    choose(item)
                  }}
                  onMouseEnter={() => setActive(index)}
                  className={`flex min-h-11 cursor-pointer items-center px-4 py-2 text-sm ${index === active ? 'bg-flare-50 text-flare-900' : 'text-ink-800'}`}
                >
                  {item.create ? (
                    <span>
                      Nieuw merk toevoegen: <strong>{item.name}</strong>
                    </span>
                  ) : (
                    item.name
                  )}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  )
}

export default BrandCombobox
