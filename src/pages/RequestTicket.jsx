import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

const SITE_URL = 'https://www.platte-river.com'
const API_URL = import.meta.env.VITE_TICKETS_API || 'https://app.platte-river.com/api/public/tickets'
const TICKETS_EMAIL = 'requests@platte-river.com'

const PUBLIC_REQUEST_TYPES = [
  'New map',
  'Data update',
  'Spatial analysis',
  'Data cleanup',
  'Web map / dashboard support',
  'Other',
]
const QUAISE_REQUEST_TYPES = [
  'Esri account setup',
  'New PDF map or exhibit',
  'Data Update',
  'Help Finding Data',
  'Spatial Analysis',
  'Esri web map, dashboard, or app',
  'Field Data Collection',
  'Site Navigation Setup',
  'Drone Imagery',
  'Training or New-Hire Walkthrough',
  'General Question',
]
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']
const MAX_FILES = 5
const MAX_FILE_BYTES = 25 * 1024 * 1024
const DETAILS_MAX = 1000
const ALLOWED_EXT = [
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'tif', 'tiff',
  'pdf', 'zip', 'csv', 'txt', 'xlsx', 'xls', 'docx', 'doc', 'pptx',
  'kml', 'kmz', 'geojson', 'json', 'gpkg',
]

const EMPTY = {
  name: '',
  email: '',
  company: '',
  requestType: '',
  otherDetail: '',
  dueDate: '',
  priority: '',
  details: '',
}

const FORMS = {
  public: {
    path: '/request',
    client: '',
    showCompany: true,
    allowOther: true,
    requestTypes: PUBLIC_REQUEST_TYPES,
    title: 'Submit a GIS Request | Platte River Analytics',
    description: 'Submit a GIS request to Platte River Analytics: new maps, data updates, spatial analysis, data cleanup, and web map or dashboard support.',
    heading: 'Submit a GIS Request',
    intro: 'Tell us what you need and we\'ll confirm by email.',
    noIndex: false,
    logo: '',
    logoAlt: '',
    premium: false,
    eyebrow: '',
  },
  quaise: {
    path: '/quaise',
    client: 'quaise',
    showCompany: false,
    allowOther: false,
    requestTypes: QUAISE_REQUEST_TYPES,
    title: 'GIS Request | Quaise Energy',
    description: 'Submit a GIS request for Quaise Energy to the Platte River Analytics team.',
    heading: 'GIS Request',
    intro: 'Share the details below. We will confirm receipt by email.',
    noIndex: true,
    logo: '/clients/quaise-logo-white.svg',
    logoAlt: 'Quaise Energy',
    premium: true,
    eyebrow: 'Client support',
  },
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function fileProblem(file) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!ALLOWED_EXT.includes(ext)) return `${file.name} is not a supported file type`
  if (file.size > MAX_FILE_BYTES) return `${file.name} is over 25 MB`
  if (file.size === 0) return `${file.name} is empty`
  return ''
}

function validate(data, allowOther) {
  const errors = {}
  if (!data.name.trim()) errors.name = 'Name is required'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email.trim())) errors.email = 'Valid email is required'
  if (!data.requestType) errors.requestType = 'Choose a request type'
  if (allowOther && data.requestType === 'Other' && !data.otherDetail.trim()) errors.otherDetail = 'Describe the request'
  if (!data.priority) errors.priority = 'Choose a priority'
  return errors
}

async function readError(res, fallback) {
  try {
    const body = await res.json()
    return body.error || fallback
  } catch {
    return fallback
  }
}

const RequestTicket = ({ variant = 'public' }) => {
  const formConfig = FORMS[variant] ?? FORMS.public
  const premium = Boolean(formConfig.premium)
  const [formData, setFormData] = useState(EMPTY)
  const [files, setFiles] = useState([])
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [formTouched, setFormTouched] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [progress, setProgress] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [reference, setReference] = useState('')
  const fileInputRef = useRef(null)
  const firstFocusRef = useRef(null)
  const formAlertRef = useRef(null)
  const [formAlert, setFormAlert] = useState('')

  useEffect(() => {
    if (!formConfig.noIndex) return undefined
    const robots = document.querySelector('meta[name="robots"]:not([data-rh])')
    const previous = robots?.getAttribute('content') ?? ''
    robots?.setAttribute('content', 'noindex, nofollow')
    return () => {
      if (robots && previous) robots.setAttribute('content', previous)
    }
  }, [formConfig.noIndex])

  const handleInputChange = (e) => {
    const { name, value } = e.target
    const next = { ...formData, [name]: name === 'details' ? value.slice(0, DETAILS_MAX) : value }
    setFormData(next)
    if (formTouched[name]) setFormErrors(validate(next, formConfig.allowOther))
  }

  const handleBlur = (e) => {
    setFormTouched((prev) => ({ ...prev, [e.target.name]: true }))
    setFormErrors(validate(formData, formConfig.allowOther))
  }

  const addFiles = (list) => {
    const incoming = Array.from(list || [])
    if (incoming.length === 0) return
    const problems = incoming.map(fileProblem).filter(Boolean)
    const good = incoming.filter((file) => !fileProblem(file))
    const merged = [...files]
    for (const file of good) {
      if (!merged.some((f) => f.name === file.name && f.size === file.size)) merged.push(file)
    }
    if (merged.length > MAX_FILES) problems.push(`Attach up to ${MAX_FILES} files`)
    setFiles(merged.slice(0, MAX_FILES))
    setFileError(problems.join('. '))
  }

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
    setFileError('')
  }

  const uploadFiles = async () => {
    if (files.length === 0) return ''
    setProgress('Preparing upload...')
    const res = await fetch(`${API_URL}/upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: files.map((f) => ({ name: f.name, size: f.size })) }),
    })
    if (!res.ok) throw new Error(await readError(res, 'Could not prepare the upload'))
    const { uploadId, slots } = await res.json()
    for (const [index, slot] of slots.entries()) {
      setProgress(`Uploading ${index + 1} of ${slots.length}...`)
      const put = await fetch(slot.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': slot.contentType },
        body: files[index],
      })
      if (!put.ok) throw new Error(`Could not upload ${slot.name}`)
    }
    return uploadId
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const form = e.target
    const website = (form.elements['website'] && form.elements['website'].value) || ''

    const errors = validate(formData, formConfig.allowOther)
    setFormErrors(errors)
    setFormTouched(Object.keys(EMPTY).reduce((acc, k) => ({ ...acc, [k]: true }), {}))
    if (Object.keys(errors).length > 0) {
      setFormAlert('Complete the required fields before submitting.')
      requestAnimationFrame(() => {
        formAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
      return
    }
    setFormAlert('')

    if (website.trim() !== '') {
      setReference('received')
      return
    }
    if (firstFocusRef.current != null && Date.now() - firstFocusRef.current < 2000) {
      setReference('received')
      return
    }

    setIsSubmitting(true)
    setSubmitError('')
    try {
      const uploadId = await uploadFiles()
      setProgress('Submitting request...')
      const payload = {
        name: formData.name,
        email: formData.email,
        requestType: formData.requestType,
        otherDetail: formConfig.allowOther ? formData.otherDetail : '',
        dueDate: formData.dueDate,
        priority: formData.priority,
        details: formData.details,
        uploadId,
        website,
      }
      if (formConfig.showCompany) payload.company = formData.company
      if (formConfig.client) payload.client = formConfig.client
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(await readError(res, 'Could not submit your request'))
      const body = await res.json()
      setReference(body.reference || 'received')
      setFormData(EMPTY)
      setFiles([])
      setFormTouched({})
    } catch (err) {
      setSubmitError(err?.message || 'Something went wrong')
    } finally {
      setIsSubmitting(false)
      setProgress('')
    }
  }

  const inputClass = (name) =>
    premium
      ? `w-full px-4 py-3 rounded-md border bg-white text-[#10202c] transition-colors focus:outline-none focus:ring-2 focus:ring-[#16324a]/20 focus:border-[#16324a] ${
          formErrors[name] && formTouched[name]
            ? 'border-red-400 bg-red-50'
            : 'border-[#d7dee4] hover:border-[#9aabba]'
        }`
      : `w-full px-4 py-3 rounded-lg border-2 transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-[#203b54] focus:border-transparent ${
          formErrors[name] && formTouched[name]
            ? 'border-red-400 bg-red-50'
            : 'border-gray-300 bg-white hover:border-[#97a3b1]'
        }`

  const fieldError = (name) =>
    formErrors[name] && formTouched[name] ? (
      <p className="mt-1 text-sm text-red-600"><i className="fas fa-info-circle mr-1"></i>{formErrors[name]}</p>
    ) : null

  const label = (htmlFor, text, required) => (
    <label htmlFor={htmlFor} className={premium ? 'block text-[13px] font-medium tracking-wide text-[#3d4c59] mb-2' : 'block text-sm font-semibold text-[#203b54] mb-2'}>
      {text} {required && <span className="text-red-500">*</span>}
    </label>
  )

  const helmet = (
    <Helmet>
      <title>{formConfig.title}</title>
      <meta name="description" content={formConfig.description} />
      {formConfig.noIndex && <meta name="robots" content="noindex, nofollow" />}
      <link rel="canonical" href={SITE_URL + formConfig.path} />
      <meta property="og:title" content={formConfig.title} />
      <meta property="og:url" content={SITE_URL + formConfig.path} />
      <meta property="og:description" content={formConfig.description} />
    </Helmet>
  )

  const successCard = (
    <div className={premium ? 'bg-white border border-[#e4eaee] rounded-2xl p-10 text-center shadow-[0_24px_60px_rgba(16,32,44,0.08)]' : 'bg-green-50 border-2 border-green-200 rounded-xl p-8 text-center'}>
      <i className={`fas fa-check-circle mb-4 ${premium ? 'text-4xl text-[#1f8a5b]' : 'text-5xl text-green-500'}`}></i>
      <h2 className={premium ? 'text-2xl font-semibold tracking-tight text-[#10202c] mb-2' : 'text-2xl font-bold text-gray-900 mb-2'}>Request received</h2>
      {reference !== 'received' && reference !== 'PRA-RECEIVED' && (
        <p className="text-gray-700 mb-2">Reference <span className="font-semibold">{reference}</span></p>
      )}
      <p className="text-gray-600 mb-6">
        We sent a confirmation to your email and someone on our team will follow up soon. To add anything, write{' '}
        <a href={`mailto:${TICKETS_EMAIL}`} className="text-[#203b54] font-semibold underline">{TICKETS_EMAIL}</a>.
      </p>
      <button onClick={() => setReference('')} className={premium ? 'text-[#10202c] font-medium hover:underline underline-offset-4' : 'text-[#203b54] font-semibold hover:underline'}>
        Submit another request
      </button>
    </div>
  )

  const requestForm = (
    <form
      noValidate
      onSubmit={handleSubmit}
      onFocus={() => {
        if (firstFocusRef.current == null) firstFocusRef.current = Date.now()
      }}
      className={premium ? 'bg-white rounded-2xl p-6 sm:p-10 border border-[#e4eaee] shadow-[0_24px_60px_rgba(16,32,44,0.08)]' : 'bg-white rounded-xl shadow-lg p-8 border border-gray-100'}
    >
                <p className="absolute -left-[9999px] top-0 opacity-0 pointer-events-none" aria-hidden="true">
                  <label>Leave empty: <input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
                </p>

                {submitError && (
                  <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                    <i className="fas fa-exclamation-triangle mr-2"></i>
                    {submitError}. You can also email <a href={`mailto:${TICKETS_EMAIL}`} className="underline font-semibold">{TICKETS_EMAIL}</a>.
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-6 mb-6">
                  <div>
                    {label('name', 'Name', true)}
                    <input type="text" id="name" name="name" autoComplete="name" required value={formData.name} onChange={handleInputChange} onBlur={handleBlur} className={inputClass('name')} placeholder="Your name" aria-invalid={Boolean(formErrors.name && formTouched.name)} />
                    {fieldError('name')}
                  </div>
                  <div>
                    {label('email', 'Email', true)}
                    <input type="email" id="email" name="email" autoComplete="email" required value={formData.email} onChange={handleInputChange} onBlur={handleBlur} className={inputClass('email')} placeholder="you@company.com" aria-invalid={Boolean(formErrors.email && formTouched.email)} />
                    {fieldError('email')}
                  </div>
                </div>

                {formConfig.showCompany && (
                  <div className="mb-6">
                    {label('company', 'Company', false)}
                    <input type="text" id="company" name="company" autoComplete="organization" value={formData.company} onChange={handleInputChange} className={inputClass('company')} placeholder="Company" />
                    <p className="mt-1 text-xs text-gray-500">Use your usual company name so the request lands on your client board.</p>
                  </div>
                )}

                <fieldset className="mb-6">
                  <legend className={premium ? 'block text-[13px] font-medium tracking-wide text-[#3d4c59] mb-3' : 'block text-sm font-semibold text-[#203b54] mb-2'}>
                    Request type <span className="text-red-500">*</span>
                  </legend>
                  <div className={premium ? 'grid sm:grid-cols-2 gap-2.5' : 'grid sm:grid-cols-2 gap-2'}>
                    {formConfig.requestTypes.map((type) => (
                      <label
                        key={type}
                        className={premium
                          ? `flex items-center gap-3 px-4 py-3.5 rounded-md border cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-[#16324a]/20 ${
                              formData.requestType === type ? 'border-[#16324a] bg-[#f7f9fb] shadow-[inset_3px_0_0_#F0411E]' : 'border-[#e4eaee] hover:border-[#9aabba]'
                            }`
                          : `flex items-center gap-3 px-4 py-3 rounded-lg border-2 cursor-pointer transition-colors ${
                              formData.requestType === type ? 'border-[#203b54] bg-[#f0f4f8]' : 'border-gray-200 hover:border-[#97a3b1]'
                            }`}
                      >
                        <input
                          type="radio"
                          name="requestType"
                          value={type}
                          required
                          checked={formData.requestType === type}
                          onChange={(e) => {
                            handleInputChange(e)
                            setFormTouched((prev) => ({ ...prev, requestType: true }))
                          }}
                          className={premium ? 'sr-only' : 'accent-[#203b54]'}
                        />
                        {premium && (
                          <span className={`h-3.5 w-3.5 flex-shrink-0 rounded-full border ${formData.requestType === type ? 'border-[#16324a] bg-[#16324a]' : 'border-[#c5d0d8] bg-white'}`} aria-hidden="true"></span>
                        )}
                        <span className={premium ? 'text-[15px] text-[#10202c]' : 'text-gray-800'}>{type}</span>
                      </label>
                    ))}
                  </div>
                  {fieldError('requestType')}
                </fieldset>

                {formConfig.allowOther && formData.requestType === 'Other' && (
                  <div className="mb-6">
                    {label('otherDetail', 'Describe the request', true)}
                    <input type="text" id="otherDetail" name="otherDetail" maxLength={200} value={formData.otherDetail} onChange={handleInputChange} onBlur={handleBlur} className={inputClass('otherDetail')} placeholder="What kind of help do you need?" />
                    {fieldError('otherDetail')}
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-6 mb-6">
                  <div>
                    {label('dueDate', 'Due date', false)}
                    <input type="date" id="dueDate" name="dueDate" value={formData.dueDate} onChange={handleInputChange} className={inputClass('dueDate')} />
                  </div>
                  <div>
                    {label('priority', 'Priority', true)}
                    <select id="priority" name="priority" required value={formData.priority} onChange={handleInputChange} onBlur={handleBlur} className={inputClass('priority')} aria-invalid={Boolean(formErrors.priority && formTouched.priority)}>
                      <option value="">Select a priority...</option>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    {fieldError('priority')}
                  </div>
                </div>

                <div className="mb-6">
                  {label('details', 'Additional details', false)}
                  <textarea id="details" name="details" rows={5} value={formData.details} onChange={handleInputChange} className={inputClass('details')} placeholder="Project area, data sources, deliverable format, anything else that helps." />
                  <p className="mt-1 text-xs text-gray-500 text-right">{formData.details.length} / {DETAILS_MAX}</p>
                </div>

                <div className="mb-8">
                  <span className={premium ? 'block text-[13px] font-medium tracking-wide text-[#3d4c59] mb-2' : 'block text-sm font-semibold text-[#203b54] mb-2'}>Files</span>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        fileInputRef.current?.click()
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragging(false)
                      addFiles(e.dataTransfer.files)
                    }}
                    className={premium
                      ? `rounded-md border border-dashed px-6 py-8 text-center cursor-pointer transition-colors ${
                          dragging ? 'border-[#16324a] bg-[#f7f9fb]' : 'border-[#cfd8df] hover:border-[#16324a]'
                        }`
                      : `rounded-lg border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-colors ${
                          dragging ? 'border-[#203b54] bg-[#f0f4f8]' : 'border-gray-300 hover:border-[#97a3b1]'
                        }`}
                  >
                    <i className={`fas fa-cloud-upload-alt mb-2 ${premium ? 'text-2xl text-[#16324a]' : 'text-3xl text-[#203b54]'}`}></i>
                    <p className={premium ? 'text-[#10202c] font-medium' : 'text-gray-700 font-medium'}>Drag files here or click to browse</p>
                    <p className="text-xs text-gray-500 mt-1">Up to {MAX_FILES} files, 25 MB each. Images, PDF, Office, CSV, KML/KMZ, GeoJSON, GeoPackage, ZIP.</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    accept={ALLOWED_EXT.map((ext) => `.${ext}`).join(',')}
                    onChange={(e) => {
                      addFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  {fileError && <p className="mt-2 text-sm text-red-600"><i className="fas fa-info-circle mr-1"></i>{fileError}</p>}
                  {files.length > 0 && (
                    <ul className="mt-3 space-y-2">
                      {files.map((file, index) => (
                        <li key={`${file.name}-${file.size}`} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm">
                          <span className="truncate text-gray-800"><i className="fas fa-paperclip mr-2 text-gray-500"></i>{file.name}</span>
                          <span className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-gray-500">{formatBytes(file.size)}</span>
                            <button type="button" onClick={() => removeFile(index)} className="text-gray-500 hover:text-red-600" aria-label={`Remove ${file.name}`}>
                              <i className="fas fa-times"></i>
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {formAlert && (
                  <div ref={formAlertRef} role="alert" className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                    <i className="fas fa-exclamation-triangle mr-2"></i>
                    {formAlert}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={premium
                    ? `w-full bg-[#10202c] text-white px-8 py-3.5 rounded-md text-[15px] font-medium tracking-wide transition-colors flex items-center justify-center space-x-2 ${
                        isSubmitting ? 'opacity-70 cursor-not-allowed' : 'hover:bg-[#1b3344]'
                      }`
                    : `w-full bg-[#203b54] text-white px-8 py-4 rounded-lg text-lg font-semibold transition-all shadow-lg hover:shadow-xl duration-300 flex items-center justify-center space-x-2 ${
                        isSubmitting ? 'opacity-70 cursor-not-allowed' : 'hover:bg-[#1a2f44]'
                      }`}
                >
                  {isSubmitting ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>{progress || 'Submitting...'}</span>
                    </>
                  ) : (
                    <>
                      <span>Submit request</span>
                      {!premium && <i className="fas fa-paper-plane"></i>}
                    </>
                  )}
                </button>
    </form>
  )

  if (premium) {
    return (
      <div className="min-h-screen bg-[#f4f6f8] text-[#10202c]" style={{ fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}>
        {helmet}
        <header className="sticky top-0 z-50 border-b border-white/10 bg-[#10202c]/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <img src={formConfig.logo} alt={formConfig.logoAlt} className="h-7 w-auto" />
            <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/55">{formConfig.eyebrow}</p>
          </div>
        </header>
        <main>
          <section className="relative overflow-hidden bg-[#10202c] text-white">
            <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle at 80% 0%, rgba(240,65,30,0.18) 0%, transparent 36%), linear-gradient(180deg, rgba(255,255,255,0.03) 0%, transparent 40%)' }}></div>
            <div className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 md:pb-20 md:pt-14 lg:px-8">
              <h1 className="max-w-2xl text-4xl font-semibold tracking-tight md:text-5xl">{formConfig.heading}</h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/70 md:text-lg">{formConfig.intro}</p>
            </div>
          </section>
          <section className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 pb-16 sm:px-6 md:-mt-10 lg:px-8">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)] lg:items-start">
              <aside className="order-2 rounded-2xl border border-[#e4eaee] bg-white p-6 shadow-[0_24px_60px_rgba(16,32,44,0.06)] lg:order-1 lg:sticky lg:top-24">
                <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6b7c89]">How this works</p>
                <ol className="mt-4 space-y-4 text-sm leading-relaxed text-[#3d4c59]">
                  <li className="flex gap-3"><span className="mt-0.5 text-[11px] font-semibold tracking-wide text-[#F0411E]">01</span><span>Choose the request type that matches the work.</span></li>
                  <li className="flex gap-3"><span className="mt-0.5 text-[11px] font-semibold tracking-wide text-[#F0411E]">02</span><span>Add timing, priority, and any files we should review.</span></li>
                  <li className="flex gap-3"><span className="mt-0.5 text-[11px] font-semibold tracking-wide text-[#F0411E]">03</span><span>We confirm by email and follow up with next steps.</span></li>
                </ol>
                <div className="mt-6 border-t border-[#e4eaee] pt-5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6b7c89]">Direct email</p>
                  <a href={`mailto:${TICKETS_EMAIL}`} className="mt-2 inline-block text-sm font-medium text-[#10202c] underline decoration-[#cfd8df] underline-offset-4 hover:decoration-[#10202c]">{TICKETS_EMAIL}</a>
                </div>
              </aside>
              <div className="order-1 lg:order-2">{reference ? successCard : requestForm}</div>
            </div>
          </section>
        </main>
        <footer className="border-t border-[#e4eaee] bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-[#6b7c89] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <Link to="/" className="text-[#10202c] hover:underline underline-offset-4">GIS support provided by Platte River Analytics</Link>
            <a href={`mailto:${TICKETS_EMAIL}`} className="text-[#10202c] hover:underline underline-offset-4">{TICKETS_EMAIL}</a>
          </div>
        </footer>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      {helmet}
      <Navbar />
      <main>
        <section className="py-16 bg-gradient-to-br from-[#203b54] via-[#2a4a6b] to-[#1a2f44] text-white relative overflow-hidden">
          <div className="absolute inset-0 opacity-10">
            <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.15) 0%, transparent 50%), radial-gradient(circle at 75% 75%, rgba(255,255,255,0.1) 0%, transparent 50%)' }}></div>
          </div>
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
            {formConfig.logo && (
              <img
                src={formConfig.logo}
                alt={formConfig.logoAlt}
                className="mx-auto mb-6 h-10 md:h-12 w-auto"
              />
            )}
            <h1 className="text-4xl md:text-5xl font-bold mb-5">{formConfig.heading}</h1>
            <p className="text-xl text-white/90 leading-relaxed">
              {formConfig.intro} Prefer email? Send it to{' '}
              <a href={`mailto:${TICKETS_EMAIL}`} className="underline font-semibold hover:text-white">{TICKETS_EMAIL}</a>.
            </p>
          </div>
        </section>

        <section className="py-16 bg-gradient-to-br from-[#f5f7f9] via-white to-[#f0f2f4]">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
            {reference ? successCard : requestForm}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}

export const QuaiseRequest = () => <RequestTicket variant="quaise" />

export default RequestTicket
